// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Test.sol";

import "../src/EscrowFactory.sol";
import "../src/PolicyInfrastructure.sol";
import { MultiPolicyGate, IPolicy } from "../src/MultiPolicyGate.sol";
import "../src/Escrow.sol";

contract EscrowFactoryTest is Test {
    EscrowFactory factory;

    PolicyInfrastructure policyA;
    PolicyInfrastructure policyB;
    MultiPolicyGate gateStandard;

    address payer   = address(0x1111);
    address payee   = address(0x2222);
    address arbiter = address(0x3333);

    function setUp() public {
        factory = new EscrowFactory();

        policyA = new PolicyInfrastructure(address(this), 2 ether, 10 ether, 0);
        policyB = new PolicyInfrastructure(address(this), 2 ether, 10 ether, 0);

        // Allow release to payee and refund gating to payer
        policyA.setAllowedTarget(payee, true);
        policyB.setAllowedTarget(payee, true);
        policyA.setAllowedTarget(payer, true);
        policyB.setAllowedTarget(payer, true);

        IPolicy[] memory policies = new IPolicy[](2);
        policies[0] = IPolicy(address(policyA));
        policies[1] = IPolicy(address(policyB));

        gateStandard = new MultiPolicyGate(address(this), policies, 2);

        // Configure STANDARD preset
        factory.setGatePreset(EscrowFactory.Profile.STANDARD, address(gateStandard));
    }

    function testCreateEscrowWithProfile_UsesPresetGate_AndIndexes() public {
        vm.prank(payer);

        address escrowAddr = factory.createEscrowWithProfile(
            EscrowFactory.Profile.STANDARD,
            payee,
            arbiter,
            1 ether,
            block.timestamp + 1 days,
            block.timestamp + 3 days
        );

        // Registry checks
        assertEq(factory.getEscrowCount(payer), 1);
        assertEq(factory.getEscrowCount(payee), 1);
        assertEq(factory.getEscrowCount(arbiter), 1);

        assertEq(factory.getEscrowAt(payer, 0), escrowAddr);

        // Sanity: escrow wiring
        NonCustodialEscrow e = NonCustodialEscrow(payable(escrowAddr));
        assertEq(e.PAYER(), payer);
        assertEq(e.PAYEE(), payee);
        assertEq(e.ARBITER(), arbiter);
        assertEq(e.AMOUNT(), 1 ether);
        assertEq(address(e.GATE()), address(gateStandard));
    }

    function testCreateEscrowWithProfile_FullFlow_FundAndRelease() public {
        vm.prank(payer);
        address escrowAddr = factory.createEscrowWithProfile(
            EscrowFactory.Profile.STANDARD,
            payee,
            arbiter,
            1 ether,
            block.timestamp + 1 days,
            block.timestamp + 3 days
        );

        NonCustodialEscrow e = NonCustodialEscrow(payable(escrowAddr));

        vm.deal(payer, 1 ether);
        vm.prank(payer);
        e.fund{value: 1 ether}();

        vm.prank(arbiter);
        e.release();

        assertEq(payee.balance, 1 ether);
    }

    function testCreateEscrowWithProfile_Reverts_WhenPresetNotConfigured() public {
        vm.prank(payer);
        vm.expectRevert(EscrowFactory.GateNotConfigured.selector);

        factory.createEscrowWithProfile(
            EscrowFactory.Profile.HIGH_RISK, // not configured
            payee,
            arbiter,
            1 ether,
            block.timestamp + 1 days,
            block.timestamp + 3 days
        );
    }
}

