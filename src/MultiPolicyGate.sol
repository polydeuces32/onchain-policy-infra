// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title MultiPolicyGate
 * @notice
 * Multi-Policy Consensus Gate (M-of-N).
 *
 * Downstream contracts call this gate BEFORE executing sensitive actions.
 * The gate then calls multiple policy contracts. If enough policies approve,
 * the action is allowed; otherwise it reverts.
 *
 * Key idea:
 * - Policies remain simple and independent
 * - The gate composes them with a threshold
 * - Still deterministic, still non-custodial
 */

interface IPolicy {
    function checkPolicy(address target, uint256 amount) external;
}

contract MultiPolicyGate {
    error NotOwner();
    error GatePaused();
    error BadThreshold();
    error NoPolicies();
    error PolicyIndexOutOfBounds();

    address public immutable OWNER;
    bool public paused;

    // Policies consulted by the gate
    IPolicy[] public policies;

    // Number of policy approvals required
    uint256 public threshold;

    event GatePausedSet(bool paused);
    event PoliciesSet(uint256 count, uint256 threshold);

    modifier onlyOwner() {
        _onlyOwner();
        _;
    }

    modifier gateActive() {
        _gateActive();
        _;
    }

    function _onlyOwner() internal view {
        if (msg.sender != OWNER) revert NotOwner();
    }

    function _gateActive() internal view {
        if (paused) revert GatePaused();
    }

    constructor(address owner_, IPolicy[] memory policies_, uint256 threshold_) {
        require(owner_ != address(0), "owner zero");
        OWNER = owner_;

        _setPolicies(policies_, threshold_);
    }

    function setPaused(bool p) external onlyOwner {
        paused = p;
        emit GatePausedSet(p);
    }

    function policyCount() external view returns (uint256) {
        return policies.length;
    }

    /**
     * @notice Replace the full policy set and threshold.
     */
    function setPolicies(IPolicy[] calldata policies_, uint256 threshold_) external onlyOwner {
        _setPolicies(policies_, threshold_);
    }

    function _setPolicies(IPolicy[] memory policies_, uint256 threshold_) internal {
        if (policies_.length == 0) revert NoPolicies();
        if (threshold_ == 0 || threshold_ > policies_.length) revert BadThreshold();

        // Clear existing
        delete policies;

        // Store new
        for (uint256 i = 0; i < policies_.length; i++) {
            policies.push(policies_[i]);
        }

        threshold = threshold_;
        emit PoliciesSet(policies_.length, threshold);
    }

    /**
     * @notice
     * Check multiple policies. Requires >= threshold approvals.
     * Any policy that reverts is treated as a "no".
     *
     * @dev
     * Deterministic: uses try/catch and counts approvals.
     * If approvals < threshold => revert.
     */
    function checkConsensus(address target, uint256 amount) external gateActive {
        uint256 approvals = 0;

        for (uint256 i = 0; i < policies.length; i++) {
            // Each policy can revert; we treat revert as "deny"
            try policies[i].checkPolicy(target, amount) {
                approvals += 1;
                if (approvals >= threshold) {
                    return; // success early
                }
            } catch {
                // ignore and continue
            }
        }

        // Not enough approvals
        revert("CONSENSUS_DENIED");
    }
}

