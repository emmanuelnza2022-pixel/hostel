pragma solidity ^0.8.20;

/// @title Campus Hostel Deposit Protection Contract
/// @notice Eliminates disputes and provides a tamper-proof system for hostel deposit refunds.
/// @dev Owner (hostel admin) and an Inspector role are supported. Students pay deposits and receive refunds.
contract CampusHostelDepositProtection {
    address public owner;
    address public inspector;

    bool private _entered;

    struct Deposit {
        uint256 amount;        // original amount deposited
        uint256 refundAmount;  // configured refund amount (partial or full)
        uint64 timestamp;      // deposit time
        bool refunded;         // whether a refund was executed
        bool exists;           // whether a deposit record exists
    }

    // student address => Deposit
    mapping(address => Deposit) private deposits;
    // list of depositors for enumeration/inspection
    address[] private depositors;

    /// Events
    event DepositReceived(address indexed student, uint256 amount);
    event RefundConfigured(address indexed student, uint256 refundAmount);
    event RefundExecuted(address indexed student, uint256 refundAmount);
    event InspectorUpdated(address indexed oldInspector, address indexed newInspector);
    event OwnerTransferred(address indexed oldOwner, address indexed newOwner);

    /// Errors
    error OnlyOwner();
    error OnlyInspectorOrOwner();
    error InvalidAddress();
    error NoActiveDeposit();
    error RefundNotConfigured();
    error RefundFailed();
    error ReentrantCall();

    modifier onlyOwner() {
        if (msg.sender != owner) revert OnlyOwner();
        _;
    }

    modifier onlyInspectorOrOwner() {
        if (msg.sender != inspector && msg.sender != owner) revert OnlyInspectorOrOwner();
        _;
    }

    modifier nonReentrant() {
        if (_entered) revert ReentrantCall();
        _entered = true;
        _;
        _entered = false;
    }

    /// @param _inspector initial inspector address (can be zero, set later)
    constructor(address _inspector) {
        owner = msg.sender;
        inspector = _inspector;
    }

    /// @notice Transfer contract ownership to a new owner
    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert InvalidAddress();
        emit OwnerTransferred(owner, newOwner);
        owner = newOwner;
    }

    /// @notice Set or update the inspector address
    function setInspector(address newInspector) external onlyOwner {
        emit InspectorUpdated(inspector, newInspector);
        inspector = newInspector;
    }

    /// @notice Students (or owner on their behalf) register a deposit by sending ETH
    /// @param student the student address receiving the deposit record
    function registerDeposit(address student) external payable {
        if (student == address(0)) revert InvalidAddress();
        require(msg.value > 0, "Deposit must be > 0");
        require(msg.sender == student || msg.sender == owner, "Only student or owner can register");

        Deposit storage d = deposits[student];
        // disallow creating a new active deposit if one already exists and is not refunded
        if (d.exists && !d.refunded) revert("Active deposit exists");

        // add to depositors list if first time
        if (!d.exists) depositors.push(student);

        d.exists = true;
        d.amount = msg.value;
        d.refundAmount = 0;
        d.timestamp = uint64(block.timestamp);
        d.refunded = false;

        emit DepositReceived(student, msg.value);
    }

    /// @notice Configure a partial or full refund amount after inspection
    /// @dev Can be called by the inspector or the owner
    function configureRefund(address student, uint256 amount) external onlyInspectorOrOwner {
        Deposit storage d = deposits[student];
        if (!d.exists || d.refunded) revert NoActiveDeposit();
        require(amount <= d.amount, "Refund cannot exceed deposit");

        d.refundAmount = amount;
        emit RefundConfigured(student, amount);
    }

    /// @notice Execute a refund to a student. Only the owner can execute the transfer.
    /// @dev Uses checks-effects-interactions and a simple nonReentrant guard.
    function executeRefund(address student) external nonReentrant onlyOwner {
        Deposit storage d = deposits[student];
        if (!d.exists || d.refunded) revert NoActiveDeposit();
        if (d.refundAmount == 0) revert RefundNotConfigured();

        uint256 amount = d.refundAmount;

        // mark refunded first to prevent reentrancy/double refunds
        d.refunded = true;
        d.exists = false;

        (bool sent, ) = student.call{value: amount}("");
        if (!sent) revert RefundFailed();

        emit RefundExecuted(student, amount);
    }

    /// @notice Get contract Ether balance
    function getContractBalance() external view returns (uint256) {
        return address(this).balance;
    }

    /// @notice Get deposit details for a student
    function getDeposit(address student) external view returns (uint256 amount, uint256 refundAmount, uint64 timestamp, bool refunded, bool exists) {
        Deposit storage d = deposits[student];
        return (d.amount, d.refundAmount, d.timestamp, d.refunded, d.exists);
    }

    /// @notice Return the list of depositors (addresses)
    function getDepositors() external view returns (address[] memory) {
        return depositors;
    }

    /// @notice Prevent accidental plain transfers — require using `registerDeposit`
    receive() external payable {
        revert("Use registerDeposit to create deposit records");
    }

    fallback() external payable {
        revert("Use registerDeposit to create deposit records");
    }
}
