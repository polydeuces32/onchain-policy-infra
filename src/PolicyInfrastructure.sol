// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * On-Chain Policy Infrastructure
 *
 * Capital safety rules enforced on-chain.
 *
 * DESIGN GOALS
 * ------------
 * - No custody of funds
 * - No yield generation
 * - Deterministic enforcement
 * - Human override (emergency pause)
 * - Composable with escrows, treasuries, agents
 *
 * This contract does NOT move funds.
 * It only enforces policy.
 */

contract PolicyInfrastructure {
    /*//////////////////////////////////////////////////////////////
                                ERRORS
    //////////////////////////////////////////////////////////////*/
    error NotOwner();
    error PolicyPaused();
    error TargetNotAllowed();
    error SpendLimitExceeded();
    error PolicyExpired();

    /*//////////////////////////////////////////////////////////////
                               STORAGE
    //////////////////////////////////////////////////////////////*/
    /// @notice Immutable policy owner (authority)
    address public immutable OWNER;

    /// @notice Global emergency pause
    bool public paused;

    /// @notice Optional policy expiration timestamp (0 = no expiry)
    uint256 public policyExpiry;

    /// @notice Maximum amount allowed per transaction
    uint256 public maxAmountPerTx;

    /// @notice Maximum amount allowed per day
    uint256 public maxAmountPerDay;

    /// @notice Amount spent per UTC day
    mapping(uint256 => uint256) public spentPerDay;

    /// @notice Allowlisted target addresses
    mapping(address => bool) public allowedTargets;

    /*//////////////////////////////////////////////////////////////
                                EVENTS
    //////////////////////////////////////////////////////////////*/
    event PolicyUpdated();
    event PolicyPausedSet(bool paused);
    event EmergencyPause(address indexed by);

    /*//////////////////////////////////////////////////////////////
                               MODIFIERS
    //////////////////////////////////////////////////////////////*/
    modifier onlyOwner() {
        _onlyOwner();
        _;
    }

    modifier policyActive() {
        _policyActive();
        _;
    }

    /*//////////////////////////////////////////////////////////////
                              CONSTRUCTOR
    //////////////////////////////////////////////////////////////*/
    constructor(
        address _owner,
        uint256 _maxAmountPerTx,
        uint256 _maxAmountPerDay,
        uint256 _policyExpiry
    ) {
        require(_owner != address(0), "owner zero");

        OWNER = _owner;
        maxAmountPerTx = _maxAmountPerTx;
        maxAmountPerDay = _maxAmountPerDay;
        policyExpiry = _policyExpiry;
    }

    /*//////////////////////////////////////////////////////////////
                        INTERNAL GUARD FUNCTIONS
    //////////////////////////////////////////////////////////////*/
    function _onlyOwner() internal view {
        if (msg.sender != OWNER) revert NotOwner();
    }

    function _policyActive() internal view {
        if (paused) revert PolicyPaused();
        if (policyExpiry != 0 && block.timestamp > policyExpiry) {
            revert PolicyExpired();
        }
    }

    /*//////////////////////////////////////////////////////////////
                        POLICY CONFIGURATION
    //////////////////////////////////////////////////////////////*/
    function setPaused(bool _paused) external onlyOwner {
        paused = _paused;
        emit PolicyPausedSet(_paused);
    }

    function setLimits(
        uint256 _maxAmountPerTx,
        uint256 _maxAmountPerDay
    ) external onlyOwner {
        maxAmountPerTx = _maxAmountPerTx;
        maxAmountPerDay = _maxAmountPerDay;
        emit PolicyUpdated();
    }

    function setPolicyExpiry(uint256 _expiry) external onlyOwner {
        policyExpiry = _expiry;
        emit PolicyUpdated();
    }

    function setAllowedTarget(address target, bool allowed)
        external
        onlyOwner
    {
        allowedTargets[target] = allowed;
        emit PolicyUpdated();
    }

    /*//////////////////////////////////////////////////////////////
                           CORE POLICY CHECK
    //////////////////////////////////////////////////////////////*/
    /**
     * @notice
     * Called by downstream contracts BEFORE executing a transfer or action.
     *
     * @param target Address the action interacts with
     * @param amount Value being authorized
     *
     * @dev
     * This function does NOT move funds.
     * If it reverts, the downstream action must not proceed.
     */
    function checkPolicy(address target, uint256 amount)
        external
        policyActive
    {
        if (!allowedTargets[target]) revert TargetNotAllowed();
        if (amount > maxAmountPerTx) revert SpendLimitExceeded();

        uint256 day = block.timestamp / 1 days;
        uint256 newTotal = spentPerDay[day] + amount;

        if (newTotal > maxAmountPerDay) revert SpendLimitExceeded();

        spentPerDay[day] = newTotal;
    }

    /*//////////////////////////////////////////////////////////////
                         EMERGENCY OVERRIDE
    //////////////////////////////////////////////////////////////*/
    /**
     * @notice
     * Immediate human override.
     * Freezes all downstream activity.
     */
    function emergencyPause() external onlyOwner {
        paused = true;
        emit EmergencyPause(msg.sender);
    }
}

