// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {
    FHE,
    ebool,
    euint8,
    euint64,
    euint128,
    eaddress,
    externalEuint8,
    externalEuint64,
    externalEuint128,
    externalEaddress
} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IConfidentialToken} from "./interfaces/IConfidentialToken.sol";

/// @title LastPing
/// @notice A secret will for confidential tokens.
///
/// The owner locks tokens, names heirs, and pings to show they are still around. When the pings
/// stop for `interval + grace` seconds, anyone may request a release. That opens a contest window in
/// which a single ping cancels it; only then can anyone claim. Balance, heirs, shares and the letter's
/// key stay encrypted, and every claim runs the same steps: an heir is paid their share, anyone
/// else is paid an encrypted zero, and only the claimant can tell which one happened.
contract LastPing is ZamaBscConfig {
    /// @notice Every will has this many slots, used or not, so the number of heirs stays hidden.
    uint256 public constant HEIR_SLOTS = 10;
    /// @notice Charged on deposits, on withdrawals, and once on the balance when a vault is released.
    uint64 public constant FEE_PERCENT = 1;
    uint256 public constant MAX_LETTER_BYTES = 4096;
    uint64 public constant MAX_PERIOD = 3650 days;

    struct Vault {
        address owner;
        uint64 interval;
        uint64 grace;
        uint64 lastPing;
        /// When claims open for the current release, or 0 if there is none. Owner actions reset it.
        uint64 claimsOpenAt;
        /// When the first claim was made, or 0. From then on the vault is final.
        uint64 releasedAt;
        euint64 balance;
        /// What has not been paid out yet. Set at release.
        euint64 remaining;
        euint128 letterKey;
        eaddress[HEIR_SLOTS] heirs;
        euint8[HEIR_SLOTS] shares;
        ebool[HEIR_SLOTS] slotClaimed;
        bytes letter;
    }

    /// @notice An encrypted will. All handles share one input proof.
    /// @dev `heirs[0]` is the residuary heir: they receive whatever percentage `shares` leaves
    /// over. `shares[i]` belongs to `heirs[i + 1]`. An empty slot is the zero address with share 0.
    struct WillInput {
        externalEaddress[HEIR_SLOTS] heirs;
        externalEuint8[HEIR_SLOTS - 1] shares;
        externalEuint128 letterKey;
        bytes inputProof;
        bytes letter;
    }

    struct Claim {
        bool made;
        bool remainderMade;
        euint64 amount;
        euint128 letterKey;
        euint64 remainder;
    }

    IConfidentialToken public immutable token;
    /// @notice Shortest interval and grace period allowed. Minutes on testnet, days in production.
    uint64 public immutable minPeriod;
    address public immutable treasury;
    /// @notice How long the owner has to cancel a requested release.
    uint64 public immutable contestWindow;
    /// @notice How long after the first claim the unclaimed remainder stays reserved.
    uint64 public immutable claimPeriod;
    /// @notice Minimum time between two fee collections.
    uint64 public immutable collectPeriod;
    uint64 public lastCollection;
    uint256 public vaultCount;

    /// @dev Nobody is allowed to decrypt this, the treasury included: a single fee reveals the amount
    /// it was charged on. See `collectFees`.
    euint64 private _feePool;

    mapping(uint256 vaultId => Vault) private _vaults;
    mapping(address owner => uint256[]) private _vaultsOf;
    mapping(uint256 vaultId => mapping(address claimant => Claim)) private _claims;

    event VaultCreated(uint256 indexed vaultId, address indexed owner, uint64 interval, uint64 grace);
    event PeriodsChanged(uint256 indexed vaultId, uint64 interval, uint64 grace);
    event WillUpdated(uint256 indexed vaultId);
    event Deposited(uint256 indexed vaultId, euint64 amount);
    event Withdrawn(uint256 indexed vaultId, euint64 amount);
    event Pinged(uint256 indexed vaultId, uint64 at);
    event ReleaseRequested(uint256 indexed vaultId, uint64 claimsOpenAt);
    event ReleaseCancelled(uint256 indexed vaultId);
    event Released(uint256 indexed vaultId, uint64 at);
    event Claimed(uint256 indexed vaultId, address indexed claimant);
    event RemainderClaimed(uint256 indexed vaultId, address indexed claimant);
    event FeesCollected(uint64 requested);

    error NotOwner();
    error NoSuchVault();
    error PeriodOutOfRange();
    error LetterTooLong();
    error AlreadyReleased();
    error StillAlive(uint256 flatlineAt);
    error AlreadyRequested();
    error ReleaseNotRequested();
    error ClaimsNotOpen(uint256 opensAt);
    error RemainderNotOpen(uint256 opensAt);
    error NotEligible();
    error NotTreasury();
    error CollectedTooRecently(uint256 nextAt);
    error AlreadyClaimed();
    error ZeroTreasury();

    constructor(
        IConfidentialToken token_,
        address treasury_,
        uint64 minPeriod_,
        uint64 contestWindow_,
        uint64 claimPeriod_,
        uint64 collectPeriod_
    ) {
        if (treasury_ == address(0)) revert ZeroTreasury();
        token = token_;
        minPeriod = minPeriod_;
        treasury = treasury_;
        contestWindow = contestWindow_;
        claimPeriod = claimPeriod_;
        collectPeriod = collectPeriod_;
        lastCollection = uint64(block.timestamp);
        _feePool = FHE.asEuint64(0);
        FHE.allowThis(_feePool);
    }

    /// @dev Owner actions work until the first claim, and each one cancels a pending release. The
    /// contest window guarantees a late owner that much time after anyone moves against the vault.
    modifier onlyLiveOwner(uint256 vaultId) {
        Vault storage v = _vaults[vaultId];
        if (v.owner == address(0)) revert NoSuchVault();
        if (v.owner != msg.sender) revert NotOwner();
        if (v.releasedAt != 0) revert AlreadyReleased();
        _;
    }

    // ---------------------------------------------------------------- owner

    function createVault(uint64 interval, uint64 grace, WillInput calldata will) external returns (uint256 vaultId) {
        vaultId = ++vaultCount;
        Vault storage v = _vaults[vaultId];
        v.owner = msg.sender;
        _vaultsOf[msg.sender].push(vaultId);
        _setPeriods(v, interval, grace);
        v.balance = FHE.asEuint64(0);
        FHE.allowThis(v.balance);
        FHE.allow(v.balance, msg.sender);

        _writeWill(v, will);
        emit VaultCreated(vaultId, msg.sender, interval, grace);
        _ping(vaultId, v);
    }

    /// @notice Replace the heirs, shares and letter. Observers learn only that something changed.
    function updateWill(uint256 vaultId, WillInput calldata will) external onlyLiveOwner(vaultId) {
        Vault storage v = _vaults[vaultId];
        _writeWill(v, will);
        emit WillUpdated(vaultId);
        _ping(vaultId, v);
    }

    /// @notice Change how often the owner must ping, and the grace period after that.
    /// @dev Counts as a ping, so the new deadline always starts from now. Without that, shortening
    /// the interval could put a vault past its deadline in the same transaction.
    function setPeriods(uint256 vaultId, uint64 interval, uint64 grace) external onlyLiveOwner(vaultId) {
        Vault storage v = _vaults[vaultId];
        _setPeriods(v, interval, grace);
        emit PeriodsChanged(vaultId, interval, grace);
        _ping(vaultId, v);
    }

    /// @notice Add funds, less the fee. LastPing must be an operator for the caller on `token`.
    /// @dev Confidential transfers move zero instead of reverting when the balance is too low, so
    /// the vault is credited with what actually arrived, never with what was asked for.
    function deposit(uint256 vaultId, externalEuint64 amount, bytes calldata inputProof)
        external
        onlyLiveOwner(vaultId)
    {
        Vault storage v = _vaults[vaultId];
        euint64 requested = FHE.fromExternal(amount, inputProof);
        FHE.allowTransient(requested, address(token));
        euint64 received = token.confidentialTransferFrom(msg.sender, address(this), requested);

        euint64 credited = _chargeFee(received);
        _setBalance(v, FHE.add(v.balance, credited));
        FHE.allow(credited, msg.sender);
        emit Deposited(vaultId, credited);
        _ping(vaultId, v);
    }

    /// @notice Take funds back, less the fee. Asking for more than the balance withdraws everything.
    function withdraw(uint256 vaultId, externalEuint64 amount, bytes calldata inputProof)
        external
        onlyLiveOwner(vaultId)
    {
        Vault storage v = _vaults[vaultId];
        euint64 taken = FHE.min(FHE.fromExternal(amount, inputProof), v.balance);
        _setBalance(v, FHE.sub(v.balance, taken));

        euint64 paid = _chargeFee(taken);
        FHE.allow(paid, msg.sender);
        FHE.allowTransient(paid, address(token));
        token.confidentialTransfer(msg.sender, paid);
        emit Withdrawn(vaultId, paid);
        _ping(vaultId, v);
    }

    /// @notice "I'm still here."
    function ping(uint256 vaultId) external onlyLiveOwner(vaultId) {
        _ping(vaultId, _vaults[vaultId]);
    }

    /// @notice Open claims immediately, without waiting for silence.
    /// @dev Heirs still have to claim: their addresses are encrypted, so the contract cannot send
    /// to them. Until the first claim, any other owner action takes this back.
    function disperse(uint256 vaultId) external onlyLiveOwner(vaultId) {
        Vault storage v = _vaults[vaultId];
        _ping(vaultId, v);
        v.claimsOpenAt = uint64(block.timestamp);
        emit ReleaseRequested(vaultId, v.claimsOpenAt);
    }

    // ---------------------------------------------------------------- heirs

    /// @notice Start the contest window of a vault whose owner has gone silent. Open to everyone.
    function requestRelease(uint256 vaultId) external {
        Vault storage v = _vaults[vaultId];
        if (v.owner == address(0)) revert NoSuchVault();
        if (v.releasedAt != 0) revert AlreadyReleased();
        uint256 silentAt = flatlineAt(vaultId);
        if (block.timestamp < silentAt) revert StillAlive(silentAt);
        if (v.claimsOpenAt != 0) revert AlreadyRequested();
        v.claimsOpenAt = uint64(block.timestamp) + contestWindow;
        emit ReleaseRequested(vaultId, v.claimsOpenAt);
    }

    /// @notice Claim once the contest window has passed. Open to everyone, once per address.
    /// @dev Never branches on an encrypted value, so a stranger's claim looks like an heir's.
    function claim(uint256 vaultId) external {
        Vault storage v = _vaults[vaultId];
        if (v.owner == address(0)) revert NoSuchVault();
        if (v.releasedAt == 0) {
            if (v.claimsOpenAt == 0) revert ReleaseNotRequested();
            if (block.timestamp < v.claimsOpenAt) revert ClaimsNotOpen(v.claimsOpenAt);
            v.releasedAt = uint64(block.timestamp);
            _setBalance(v, _chargeFee(v.balance));
            v.remaining = v.balance;
            emit Released(vaultId, uint64(block.timestamp));
        }

        Claim storage c = _claims[vaultId][msg.sender];
        if (c.made) revert AlreadyClaimed();
        c.made = true;

        // Summing over all slots lets one person hold several of them.
        ebool isHeir = FHE.asEbool(false);
        euint8 percent = FHE.asEuint8(0);
        euint8 zero = FHE.asEuint8(0);
        for (uint256 i = 0; i < HEIR_SLOTS; i++) {
            ebool matches = FHE.eq(v.heirs[i], msg.sender);
            isHeir = FHE.or(isHeir, matches);
            v.slotClaimed[i] = FHE.or(v.slotClaimed[i], matches);
            FHE.allowThis(v.slotClaimed[i]);
            percent = FHE.add(percent, FHE.select(matches, v.shares[i], zero));
        }

        // `balance` is frozen once released, so the order of claims does not matter. The product
        // fits in 64 bits up to about 184 billion tokens at 6 decimals.
        // The cap only matters for a late claim made after the remainder was handed on.
        euint64 amount = FHE.min(FHE.div(FHE.mul(v.balance, FHE.asEuint64(percent)), 100), v.remaining);
        v.remaining = FHE.sub(v.remaining, amount);
        FHE.allowThis(v.remaining);
        euint128 key = FHE.select(isHeir, v.letterKey, FHE.asEuint128(0));

        c.amount = amount;
        c.letterKey = key;
        FHE.allowThis(amount);
        FHE.allow(amount, msg.sender);
        FHE.allowThis(key);
        FHE.allow(key, msg.sender);

        FHE.allowTransient(amount, address(token));
        token.confidentialTransfer(msg.sender, amount);
        emit Claimed(vaultId, msg.sender);
    }

    /// @notice Collect what nobody claimed, once `claimPeriod` has passed since the first claim.
    /// @dev It belongs to the first heir in the will's order who did claim, or to the owner if none
    /// did. Everyone else who calls is paid an encrypted zero, so the successor stays hidden too.
    function claimRemainder(uint256 vaultId) external {
        Vault storage v = _vaults[vaultId];
        if (v.owner == address(0)) revert NoSuchVault();
        if (v.releasedAt == 0) revert ReleaseNotRequested();
        uint256 opensAt = uint256(v.releasedAt) + claimPeriod;
        if (block.timestamp < opensAt) revert RemainderNotOpen(opensAt);

        Claim storage c = _claims[vaultId][msg.sender];
        if (!c.made && msg.sender != v.owner) revert NotEligible();
        if (c.remainderMade) revert AlreadyClaimed();
        c.remainderMade = true;

        eaddress successor = FHE.asEaddress(v.owner);
        for (uint256 i = HEIR_SLOTS; i > 0; i--) {
            successor = FHE.select(v.slotClaimed[i - 1], v.heirs[i - 1], successor);
        }
        euint64 amount = FHE.select(FHE.eq(successor, msg.sender), v.remaining, FHE.asEuint64(0));
        v.remaining = FHE.sub(v.remaining, amount);
        FHE.allowThis(v.remaining);

        c.remainder = amount;
        FHE.allowThis(amount);
        FHE.allow(amount, msg.sender);
        FHE.allowTransient(amount, address(token));
        token.confidentialTransfer(msg.sender, amount);
        emit RemainderClaimed(vaultId, msg.sender);
    }

    // ---------------------------------------------------------------- fees

    /// @notice Pay the treasury exactly `amount`, or an encrypted zero if the pool holds less.
    /// @dev Paying out the pool's total would leak: a treasury could surround one stranger's deposit
    /// with its own and subtract. This way each call answers a single yes-or-no question, at most
    /// once per `collectPeriod`, about a pool that everyone else keeps changing.
    function collectFees(uint64 amount) external {
        if (msg.sender != treasury) revert NotTreasury();
        uint256 nextAt = uint256(lastCollection) + collectPeriod;
        if (block.timestamp < nextAt) revert CollectedTooRecently(nextAt);
        lastCollection = uint64(block.timestamp);

        euint64 paid = FHE.select(FHE.ge(_feePool, amount), FHE.asEuint64(amount), FHE.asEuint64(0));
        _feePool = FHE.sub(_feePool, paid);
        FHE.allowThis(_feePool);

        FHE.allowTransient(paid, address(token));
        token.confidentialTransfer(treasury, paid);
        emit FeesCollected(amount);
    }

    // ---------------------------------------------------------------- views

    /// @notice Everything about a vault that is public.
    function vaultInfo(uint256 vaultId)
        external
        view
        returns (address owner, uint64 interval, uint64 grace, uint64 lastPing, uint64 claimsOpenAt, uint64 releasedAt)
    {
        Vault storage v = _vaults[vaultId];
        return (v.owner, v.interval, v.grace, v.lastPing, v.claimsOpenAt, v.releasedAt);
    }

    function vaultsOf(address owner) external view returns (uint256[] memory) {
        return _vaultsOf[owner];
    }

    /// @notice From this moment on a release can be requested.
    function flatlineAt(uint256 vaultId) public view returns (uint256) {
        Vault storage v = _vaults[vaultId];
        return uint256(v.lastPing) + v.interval + v.grace;
    }

    /// @notice Encrypted handle. Only the owner can decrypt it.
    function balanceOf(uint256 vaultId) external view returns (euint64) {
        return _vaults[vaultId].balance;
    }

    /// @notice Encrypted handles. Only the owner can decrypt them.
    function willOf(uint256 vaultId)
        external
        view
        returns (eaddress[HEIR_SLOTS] memory heirs, euint8[HEIR_SLOTS] memory shares, euint128 letterKey)
    {
        Vault storage v = _vaults[vaultId];
        return (v.heirs, v.shares, v.letterKey);
    }

    /// @notice The letter, already encrypted off-chain. Useless without its key.
    function letterOf(uint256 vaultId) external view returns (bytes memory) {
        return _vaults[vaultId].letter;
    }

    /// @notice Encrypted handles. Only the claimant can decrypt them; both are zero for a stranger.
    function claimOf(uint256 vaultId, address claimant)
        external
        view
        returns (bool made, euint64 amount, euint128 letterKey)
    {
        Claim storage c = _claims[vaultId][claimant];
        return (c.made, c.amount, c.letterKey);
    }

    /// @notice Encrypted handle. Only the claimant can decrypt it.
    function remainderOf(uint256 vaultId, address claimant) external view returns (bool made, euint64 amount) {
        Claim storage c = _claims[vaultId][claimant];
        return (c.remainderMade, c.remainder);
    }

    // ------------------------------------------------------------- internals

    function _ping(uint256 vaultId, Vault storage v) private {
        v.lastPing = uint64(block.timestamp);
        if (v.claimsOpenAt != 0) {
            v.claimsOpenAt = 0;
            emit ReleaseCancelled(vaultId);
        }
        emit Pinged(vaultId, uint64(block.timestamp));
    }

    function _setPeriods(Vault storage v, uint64 interval, uint64 grace) private {
        if (interval < minPeriod || interval > MAX_PERIOD || grace < minPeriod || grace > MAX_PERIOD) {
            revert PeriodOutOfRange();
        }
        v.interval = interval;
        v.grace = grace;
    }

    /// @dev Moves the fee on `amount` into the pool and returns what is left.
    function _chargeFee(euint64 amount) private returns (euint64) {
        euint64 fee = FHE.div(amount, 100 / FEE_PERCENT);
        _feePool = FHE.add(_feePool, fee);
        FHE.allowThis(_feePool);
        return FHE.sub(amount, fee);
    }

    function _setBalance(Vault storage v, euint64 balance) private {
        v.balance = balance;
        FHE.allowThis(balance);
        FHE.allow(balance, v.owner);
    }

    /// @dev Encrypted shares cannot be checked with `require`, so they are made valid instead: each
    /// is capped at what is left of 100%, and the residuary heir takes the rest. Shares therefore
    /// always add up to exactly 100 and a vault can never owe more than it holds.
    function _writeWill(Vault storage v, WillInput calldata will) private {
        if (will.letter.length > MAX_LETTER_BYTES) revert LetterTooLong();

        for (uint256 i = 0; i < HEIR_SLOTS; i++) {
            eaddress heir = FHE.fromExternal(will.heirs[i], will.inputProof);
            v.heirs[i] = heir;
            v.slotClaimed[i] = FHE.asEbool(false);
            FHE.allowThis(v.slotClaimed[i]);
            FHE.allowThis(heir);
            FHE.allow(heir, msg.sender);
        }

        euint8 remaining = FHE.asEuint8(100);
        for (uint256 i = 1; i < HEIR_SLOTS; i++) {
            euint8 share = FHE.min(FHE.fromExternal(will.shares[i - 1], will.inputProof), remaining);
            remaining = FHE.sub(remaining, share);
            _setShare(v, i, share);
        }
        _setShare(v, 0, remaining);

        euint128 key = FHE.fromExternal(will.letterKey, will.inputProof);
        v.letterKey = key;
        FHE.allowThis(key);
        FHE.allow(key, msg.sender);
        v.letter = will.letter;
    }

    function _setShare(Vault storage v, uint256 slot, euint8 share) private {
        v.shares[slot] = share;
        FHE.allowThis(share);
        FHE.allow(share, msg.sender);
    }
}
