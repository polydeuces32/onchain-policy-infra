// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Script.sol";

import "../src/PolicyInfrastructure.sol";
import { MultiPolicyGate, IPolicy } from "../src/MultiPolicyGate.sol";
import "../src/EscrowFactory.sol";

/**
 * @title Deploy
 * @notice End-to-end deployment for:
 *  - Policy modules
 *  - Gate presets (STANDARD / HIGH_RISK / ENTERPRISE)
 *  - EscrowFactory wired with presets
 *
 * Run:
 *   forge script script/Deploy.s.sol --broadcast --rpc-url <RPC>
 */
contract Deploy is Script {
    function run() external {
        // ====== CONFIG ======
        address deployer = msg.sender;

        // Example parameters (adjust for prod)
        uint256 dailyLimitStandard = 10 ether;
        uint256 dailyLimitHighRisk = 2 ether;
        uint256 dailyLimitEnterprise = 50 ether;

        uint256 txLimitStandard = 2 ether;
        uint256 txLimitHighRisk = 1 ether;
        uint256 txLimitEnterprise = 10 ether;

        vm.startBroadcast();

        // ====== STANDARD POLICY SET ======
        PolicyInfrastructure standardPolicy = new PolicyInfrastructure(
            deployer,
            txLimitStandard,
            dailyLimitStandard,
            0
        );

        IPolicy[] memory standardPolicies = new IPolicy[](1);
        standardPolicies[0] = IPolicy(address(standardPolicy));

        MultiPolicyGate standardGate = new MultiPolicyGate(
            deployer,
            standardPolicies,
            1
        );

        // ====== HIGH-RISK POLICY SET ======
        PolicyInfrastructure highRiskPolicy = new PolicyInfrastructure(
            deployer,
            txLimitHighRisk,
            dailyLimitHighRisk,
            0
        );

        IPolicy[] memory highRiskPolicies = new IPolicy[](1);
        highRiskPolicies[0] = IPolicy(address(highRiskPolicy));

        MultiPolicyGate highRiskGate = new MultiPolicyGate(
            deployer,
            highRiskPolicies,
            1
        );

        // ====== ENTERPRISE POLICY SET ======
        PolicyInfrastructure enterprisePolicy = new PolicyInfrastructure(
            deployer,
            txLimitEnterprise,
            dailyLimitEnterprise,
            0
        );

        IPolicy[] memory enterprisePolicies = new IPolicy[](1);
        enterprisePolicies[0] = IPolicy(address(enterprisePolicy));

        MultiPolicyGate enterpriseGate = new MultiPolicyGate(
            deployer,
            enterprisePolicies,
            1
        );

        // ====== FACTORY ======
        EscrowFactory factory = new EscrowFactory();

        // Wire presets
        factory.setGatePreset(
            EscrowFactory.Profile.STANDARD,
            address(standardGate)
        );

        factory.setGatePreset(
            EscrowFactory.Profile.HIGH_RISK,
            address(highRiskGate)
        );

        factory.setGatePreset(
            EscrowFactory.Profile.ENTERPRISE,
            address(enterpriseGate)
        );

        vm.stopBroadcast();

        // ====== LOG OUTPUT ======
        console2.log("Deployed EscrowFactory:", address(factory));

        console2.log("STANDARD Gate:", address(standardGate));
        console2.log("HIGH_RISK Gate:", address(highRiskGate));
        console2.log("ENTERPRISE Gate:", address(enterpriseGate));

        console2.log("STANDARD Policy:", address(standardPolicy));
        console2.log("HIGH_RISK Policy:", address(highRiskPolicy));
        console2.log("ENTERPRISE Policy:", address(enterprisePolicy));
    }
}

