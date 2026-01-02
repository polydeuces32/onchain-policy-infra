// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./MultiPolicyGate.sol";

/**
 * @title NonCustodialEscrow
 * @notice Institutional escrow with:
 * - Policy-gated release (arbiter constrained by consensus)
 * - Optional dispute mode (enables policy veto on refunds during dispute window)
 * - Final failsafe deadline where refund is unstoppable
 */
contract NonCustodialEscrow {
    enum State {
        Created,
        Funded,
        Released,
        Refunded
    }

    address public immutable PAYER;
    address public immutable PAYEE;
    address public immutable ARBITER;

    uint256 public immutable AMOUNT;
    uint256 public immutable RELEASE_DEADLINE;

    // After this time, refund becomes unstoppable (bypasses gate even if paused/denied)
    uint256 public immutable FINAL_REFUND_DEADLINE;

    MultiPolicyGate public immutable GATE;

    State public state;

    // NEW: dispute flag (enables refund veto during dispute window)
    bool public disputed;
    bytes32 public disputeReasonHash;

    event Funded(address indexed from, uint256 amount);
    event Released(address indexed to, uint256 amount);
    event Refunded(address indexed to, uint256 amount);

    event DisputeRaised(address indexed by, bytes32 reasonHash);
    event DisputeCleared(address indexed by);

    error NotPayer();
    error NotArbiter();
    error InvalidState();
    error DeadlineNotReached();
    error WrongAmount();
    error BadFinalDeadline();

    error AlreadyDisputed();
    error NotDisputed();

    constructor(
        address payer_,
        address payee_,
        address arbiter_,
        uint256 amount_,
        uint256 releaseDeadline_,
        uint256 finalRefundDeadline_,
        address gate_
    ) {
        require(payer_ != address(0), "payer zero");
        require(payee_ != address(0), "payee zero");
        require(arbiter_ != address(0), "arbiter zero");
        require(gate_ != address(0), "gate zero");
        require(amount_ > 0, "amount zero");
        require(releaseDeadline_ > block.timestamp, "bad release deadline");
        if (finalRefundDeadline_ <= releaseDeadline_) revert BadFinalDeadline();

        PAYER = payer_;
        PAYEE = payee_;
        ARBITER = arbiter_;
        AMOUNT = amount_;
        RELEASE_DEADLINE = releaseDeadline_;
        FINAL_REFUND_DEADLINE = finalRefundDeadline_;

        GATE = MultiPolicyGate(gate_);

        state = State.Created;
    }

    function fund() external payable {
        if (msg.sender != PAYER) revert NotPayer();
        if (state != State.Created) revert InvalidState();
        if (msg.value != AMOUNT) revert WrongAmount();

        state = State.Funded;
        emit Funded(msg.sender, msg.value);
    }

    /**
     * @notice Arbiter releases funds to payee (CONSENSUS GATED).
     */
    function release() external {
        if (msg.sender != ARBITER) revert NotArbiter();
        if (state != State.Funded) revert InvalidState();

        // Consensus gate for release to PAYEE
        GATE.checkConsensus(PAYEE, AMOUNT);

        state = State.Released;
        _send(PAYEE);

        emit Released(PAYEE, AMOUNT);
    }

    /**
     * @notice Arbiter can raise a dispute (enables refund veto during dispute window).
     * @param reasonHash Optional hash of off-chain evidence pointer / memo (IPFS CID hash, case id, etc.)
     */
    function raiseDispute(bytes32 reasonHash) external {
        if (msg.sender != ARBITER) revert NotArbiter();
        if (state != State.Funded) revert InvalidState();
        if (disputed) revert AlreadyDisputed();

        disputed = true;
        disputeReasonHash = reasonHash;

        emit DisputeRaised(msg.sender, reasonHash);
    }

    /**
     * @notice Arbiter clears dispute (returns to normal refund behavior).
     */
    function clearDispute() external {
        if (msg.sender != ARBITER) revert NotArbiter();
        if (state != State.Funded) revert InvalidState();
        if (!disputed) revert NotDisputed();

        disputed = false;
        disputeReasonHash = bytes32(0);

        emit DisputeCleared(msg.sender);
    }

    /**
     * @notice Refund flow:
     * - Must be after RELEASE_DEADLINE
     * - If before FINAL_REFUND_DEADLINE:
     *      - if disputed: CONSENSUS GATED (policy veto possible)
     *      - else: refund is allowed without gate (normal behavior)
     * - If after FINAL_REFUND_DEADLINE: ALWAYS AVAILABLE (failsafe)
     */
    function refund() external {
        if (state != State.Funded) revert InvalidState();
        if (block.timestamp < RELEASE_DEADLINE) revert DeadlineNotReached();

        // Dispute window: only veto refunds if a dispute is active
        if (block.timestamp < FINAL_REFUND_DEADLINE && disputed) {
            GATE.checkConsensus(PAYER, AMOUNT);
        }

        state = State.Refunded;
        _send(PAYER);

        emit Refunded(PAYER, AMOUNT);
    }

    function _send(address to) internal {
        (bool ok, ) = to.call{value: address(this).balance}("");
        require(ok, "eth send failed");
    }

    receive() external payable {
        revert("use fund()");
    }
}

