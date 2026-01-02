// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./Escrow.sol";

/**
 * @title EscrowFactory
 * @notice Deploys NonCustodialEscrow instances and keeps a simple registry.
 *
 * Upgrade: Gate Presets
 * - Users choose a profile (STANDARD / HIGH_RISK / ENTERPRISE)
 * - Factory uses a preset gate address (no user pasting addresses)
 */
contract EscrowFactory {
    enum Profile {
        STANDARD,
        HIGH_RISK,
        ENTERPRISE
    }

    address public owner;

    mapping(address => address[]) private _byUser;

    // Gate presets per profile
    mapping(Profile => address) public gateForProfile;

    event GatePresetSet(Profile indexed profile, address indexed gate);
    event OwnershipTransferred(address indexed oldOwner, address indexed newOwner);

    event EscrowCreated(
        address indexed escrow,
        address indexed payer,
        address indexed payee,
        address arbiter,
        address gate,
        uint256 amount,
        uint256 releaseDeadline,
        uint256 finalRefundDeadline,
        Profile profile
    );

    error NotOwner();
    error ZeroAddress();
    error BadDeadlines();
    error BadAmount();
    error GateNotConfigured();
    error IndexOutOfBounds();

    constructor() {
        owner = msg.sender;
        emit OwnershipTransferred(address(0), msg.sender);
    }

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert ZeroAddress();
        emit OwnershipTransferred(owner, newOwner);
        owner = newOwner;
    }

    /**
     * @notice Set preset gate addresses for each profile.
     * @dev Owner-managed (you can later replace with timelock / multi-sig).
     */
    function setGatePreset(Profile profile, address gate) external onlyOwner {
        if (gate == address(0)) revert ZeroAddress();
        gateForProfile[profile] = gate;
        emit GatePresetSet(profile, gate);
    }

    /**
     * @notice Create escrow with a preset profile (payer = msg.sender).
     */
    function createEscrowWithProfile(
        Profile profile,
        address payee,
        address arbiter,
        uint256 amount,
        uint256 releaseDeadline,
        uint256 finalRefundDeadline
    ) external returns (address escrow) {
        if (payee == address(0) || arbiter == address(0)) revert ZeroAddress();
        if (amount == 0) revert BadAmount();
        if (releaseDeadline <= block.timestamp || finalRefundDeadline <= releaseDeadline) revert BadDeadlines();

        address gate = gateForProfile[profile];
        if (gate == address(0)) revert GateNotConfigured();

        NonCustodialEscrow e = new NonCustodialEscrow(
            msg.sender,
            payee,
            arbiter,
            amount,
            releaseDeadline,
            finalRefundDeadline,
            gate
        );

        escrow = address(e);

        // Registry indexing
        _byUser[msg.sender].push(escrow);
        _byUser[payee].push(escrow);
        _byUser[arbiter].push(escrow);

        emit EscrowCreated(
            escrow,
            msg.sender,
            payee,
            arbiter,
            gate,
            amount,
            releaseDeadline,
            finalRefundDeadline,
            profile
        );
    }

    /**
     * @notice Legacy path: create escrow with an explicit gate address.
     * @dev Keep this for power-users; UI can use the profile path.
     * @dev Note: Profile.STANDARD is emitted as a placeholder since custom gates don't map to a profile.
     */
    function createEscrow(
        address payee,
        address arbiter,
        uint256 amount,
        uint256 releaseDeadline,
        uint256 finalRefundDeadline,
        address gate
    ) external returns (address escrow) {
        if (payee == address(0) || arbiter == address(0) || gate == address(0)) revert ZeroAddress();
        if (amount == 0) revert BadAmount();
        if (releaseDeadline <= block.timestamp || finalRefundDeadline <= releaseDeadline) revert BadDeadlines();

        NonCustodialEscrow e = new NonCustodialEscrow(
            msg.sender,
            payee,
            arbiter,
            amount,
            releaseDeadline,
            finalRefundDeadline,
            gate
        );

        escrow = address(e);

        _byUser[msg.sender].push(escrow);
        _byUser[payee].push(escrow);
        _byUser[arbiter].push(escrow);

        emit EscrowCreated(
            escrow,
            msg.sender,
            payee,
            arbiter,
            gate,
            amount,
            releaseDeadline,
            finalRefundDeadline,
            Profile.STANDARD
        );
    }

    function getEscrows(address user) external view returns (address[] memory) {
        return _byUser[user];
    }

    function getEscrowCount(address user) external view returns (uint256) {
        return _byUser[user].length;
    }

    function getEscrowAt(address user, uint256 index) external view returns (address) {
        if (index >= _byUser[user].length) revert IndexOutOfBounds();
        return _byUser[user][index];
    }
}

