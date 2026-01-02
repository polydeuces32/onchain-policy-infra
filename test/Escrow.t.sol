// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Test.sol";

import "../src/PolicyInfrastructure.sol";
import { MultiPolicyGate, IPolicy } from "../src/MultiPolicyGate.sol";
import "../src/Escrow.sol";

contract EscrowConsensusTest is Test {
    PolicyInfrastructure policyA;
    PolicyInfrastructure policyB;
    MultiPolicyGate gate;
    NonCustodialEscrow escrow;

    IPolicy[] policies;

    address payer   = address(0x1111);
    address payee   = address(0x2222);
    address arbiter = address(0x3333);

    function setUp() public {
        policyA = new PolicyInfrastructure(address(this), 2 ether, 10 ether, 0);
        policyB = new PolicyInfrastructure(address(this), 2 ether, 10 ether, 0);

        // Release is gated to PAYEE, dispute refund veto (when active) gates to PAYER
        policyA.setAllowedTarget(payee, true);
        policyB.setAllowedTarget(payee, true);

        policyA.setAllowedTarget(payer, true);
        policyB.setAllowedTarget(payer, true);

        policies = new IPolicy[](2);
        policies[0] = IPolicy(address(policyA));
        policies[1] = IPolicy(address(policyB));

        gate = new MultiPolicyGate(address(this), policies, 2);

        escrow = new NonCustodialEscrow(
            payer,
            payee,
            arbiter,
            1 ether,
            block.timestamp + 1 days,   // RELEASE_DEADLINE
            block.timestamp + 3 days,   // FINAL_REFUND_DEADLINE (failsafe)
            address(gate)
        );
    }

    function testReleaseSucceeds_WhenAllPoliciesApprove() public {
        vm.deal(payer, 1 ether);
        vm.prank(payer);
        escrow.fund{value: 1 ether}();

        vm.prank(arbiter);
        escrow.release();

        assertEq(payee.balance, 1 ether);
    }

    function testRefundNotGated_WhenNoDispute_AfterReleaseDeadline() public {
        vm.deal(payer, 1 ether);
        vm.prank(payer);
        escrow.fund{value: 1 ether}();

        // Even if policies deny payer (doesn't matter when no dispute)
        policyA.setAllowedTarget(payer, false);
        policyB.setAllowedTarget(payer, false);
        gate.setPaused(true);

        // Past release deadline, but before final refund deadline
        vm.warp(escrow.RELEASE_DEADLINE() + 1 days);

        // Should still succeed because dispute is NOT active
        escrow.refund();

        assertEq(payer.balance, 1 ether);
    }

    function testRefundVetoed_DuringDisputeWindow_WhenDisputed_AndOnePolicyDenies() public {
        vm.deal(payer, 1 ether);
        vm.prank(payer);
        escrow.fund{value: 1 ether}();

        // Raise dispute (enables policy veto)
        vm.prank(arbiter);
        escrow.raiseDispute(keccak256("case-123"));

        // Move past release deadline, but still within dispute window
        vm.warp(escrow.RELEASE_DEADLINE() + 1 days);

        // One policy denies payer refund -> 2-of-2 fails
        policyB.setAllowedTarget(payer, false);

        vm.expectRevert(bytes("CONSENSUS_DENIED"));
        escrow.refund();
    }

    function testRefundAlwaysWorks_AfterFinalRefundDeadline_EvenIfDisputedDeniedAndGatePaused() public {
        vm.deal(payer, 1 ether);
        vm.prank(payer);
        escrow.fund{value: 1 ether}();

        // Enable dispute
        vm.prank(arbiter);
        escrow.raiseDispute(keccak256("case-999"));

        // Deny and pause (would block gated calls)
        policyA.setAllowedTarget(payer, false);
        policyB.setAllowedTarget(payer, false);
        gate.setPaused(true);

        // Warp beyond FINAL_REFUND_DEADLINE (failsafe bypass)
        vm.warp(escrow.FINAL_REFUND_DEADLINE() + 1 days);

        escrow.refund();

        assertEq(payer.balance, 1 ether);
    }
}

