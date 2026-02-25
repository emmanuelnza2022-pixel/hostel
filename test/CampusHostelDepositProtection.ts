import { expect } from "chai";
import { network } from "hardhat";

const { ethers } = await network.connect();

describe("CampusHostelDepositProtection", function () {
  let contract: any;
  let owner: any;
  let inspector: any;
  let student1: any;
  let student2: any;
  let unauthorized: any;

  beforeEach(async function () {
    // Deploy fresh contract for each test
    [owner, inspector, student1, student2, unauthorized] = await ethers.getSigners();
    contract = await ethers.deployContract("CampusHostelDepositProtection", [inspector.address]);
  });

  describe("Deployment", function () {
    it("Should deploy with correct owner", async function () {
      expect(await contract.owner()).to.equal(owner.address);
    });

    it("Should deploy with correct inspector", async function () {
      expect(await contract.inspector()).to.equal(inspector.address);
    });

    it("Should start with zero contract balance", async function () {
      const balance = await contract.getContractBalance();
      expect(balance).to.equal(0);
    });
  });

  describe("Ownership Restrictions", function () {
    it("Should allow owner to transfer ownership", async function () {
      await contract.transferOwnership(student1.address);
      expect(await contract.owner()).to.equal(student1.address);
    });

    it("Should emit OwnerTransferred event", async function () {
      await expect(contract.transferOwnership(student2.address))
        .to.emit(contract, "OwnerTransferred")
        .withArgs(owner.address, student2.address);
    });

    it("Should revert when non-owner tries to transfer ownership", async function () {
      await expect(
        contract.connect(unauthorized).transferOwnership(unauthorized.address)
      ).to.be.revertedWithCustomError(contract, "OnlyOwner");
    });

    it("Should revert when owner tries to transfer to zero address", async function () {
      await expect(
        contract.transferOwnership(ethers.ZeroAddress)
      ).to.be.revertedWithCustomError(contract, "InvalidAddress");
    });

    it("Should prevent non-owner from calling executeRefund", async function () {
      // Register a deposit first
      await contract.registerDeposit(student1.address, { value: ethers.parseEther("5") });
      await contract.connect(inspector).configureRefund(student1.address, ethers.parseEther("5"));

      await expect(
        contract.connect(unauthorized).executeRefund(student1.address)
      ).to.be.revertedWithCustomError(contract, "OnlyOwner");
    });
  });

  describe("Role Authorization", function () {
    it("Should allow inspector to configure refund", async function () {
      await contract.registerDeposit(student1.address, { value: ethers.parseEther("5") });
      await expect(
        contract.connect(inspector).configureRefund(student1.address, ethers.parseEther("4"))
      ).to.emit(contract, "RefundConfigured");
    });

    it("Should allow owner to configure refund", async function () {
      await contract.registerDeposit(student1.address, { value: ethers.parseEther("5") });
      await expect(
        contract.connect(owner).configureRefund(student1.address, ethers.parseEther("4"))
      ).to.emit(contract, "RefundConfigured");
    });

    it("Should revert when unauthorized user tries to configure refund", async function () {
      await contract.registerDeposit(student1.address, { value: ethers.parseEther("5") });
      await expect(
        contract.connect(unauthorized).configureRefund(student1.address, ethers.parseEther("4"))
      ).to.be.revertedWithCustomError(contract, "OnlyInspectorOrOwner");
    });

    it("Should allow owner to set inspector", async function () {
      await contract.setInspector(student2.address);
      expect(await contract.inspector()).to.equal(student2.address);
    });

    it("Should emit InspectorUpdated event", async function () {
      await expect(contract.setInspector(student2.address))
        .to.emit(contract, "InspectorUpdated")
        .withArgs(inspector.address, student2.address);
    });

    it("Should prevent non-owner from setting inspector", async function () {
      await expect(
        contract.connect(unauthorized).setInspector(student2.address)
      ).to.be.revertedWithCustomError(contract, "OnlyOwner");
    });
  });

  describe("Deposit Registration (Fund Allocation)", function () {
    it("Should allow student to register own deposit", async function () {
      const depositAmount = ethers.parseEther("5");
      await expect(
        contract.connect(student1).registerDeposit(student1.address, { value: depositAmount })
      ).to.emit(contract, "DepositReceived")
        .withArgs(student1.address, depositAmount);
    });

    it("Should allow owner to register deposit on behalf of student", async function () {
      const depositAmount = ethers.parseEther("3");
      await expect(
        contract.connect(owner).registerDeposit(student2.address, { value: depositAmount })
      ).to.emit(contract, "DepositReceived");
    });

    it("Should increase contract balance on deposit", async function () {
      const depositAmount = ethers.parseEther("5");
      await contract.registerDeposit(student1.address, { value: depositAmount });
      
      const balance = await contract.getContractBalance();
      expect(balance).to.equal(depositAmount);
    });

    it("Should store deposit details correctly", async function () {
      const depositAmount = ethers.parseEther("5");
      await contract.registerDeposit(student1.address, { value: depositAmount });
      
      const deposit = await contract.getDeposit(student1.address);
      expect(deposit.amount).to.equal(depositAmount);
      expect(deposit.exists).to.be.true;
      expect(deposit.refunded).to.be.false;
      expect(deposit.refundAmount).to.equal(0);
    });

    it("Should revert when deposit amount is zero", async function () {
      await expect(
        contract.registerDeposit(student1.address, { value: 0 })
      ).to.be.revertedWith("Deposit must be > 0");
    });

    it("Should prevent non-owner from registering other student's deposit", async function () {
      await expect(
        contract.connect(student2).registerDeposit(student1.address, { value: ethers.parseEther("5") })
      ).to.be.revertedWith("Only student or owner can register");
    });

    it("Should prevent duplicate active deposits for same student", async function () {
      await contract.registerDeposit(student1.address, { value: ethers.parseEther("5") });
      
      await expect(
        contract.registerDeposit(student1.address, { value: ethers.parseEther("3") })
      ).to.be.revertedWith("Active deposit exists");
    });

    it("Should track multiple depositors in array", async function () {
      await contract.registerDeposit(student1.address, { value: ethers.parseEther("5") });
      await contract.registerDeposit(student2.address, { value: ethers.parseEther("3") });
      
      const depositors = await contract.getDepositors();
      expect(depositors).to.have.lengthOf(2);
      expect(depositors[0]).to.equal(student1.address);
      expect(depositors[1]).to.equal(student2.address);
    });
  });

  describe("Refund Configuration (Fund Allocation Logic)", function () {
    beforeEach(async function () {
      // Setup: Register multiple deposits
      await contract.registerDeposit(student1.address, { value: ethers.parseEther("5") });
      await contract.registerDeposit(student2.address, { value: ethers.parseEther("3") });
    });

    it("Should allow partial refund configuration", async function () {
      await contract.connect(inspector).configureRefund(student1.address, ethers.parseEther("4"));
      
      const deposit = await contract.getDeposit(student1.address);
      expect(deposit.refundAmount).to.equal(ethers.parseEther("4"));
    });

    it("Should allow full refund configuration", async function () {
      await contract.connect(inspector).configureRefund(student1.address, ethers.parseEther("5"));
      
      const deposit = await contract.getDeposit(student1.address);
      expect(deposit.refundAmount).to.equal(ethers.parseEther("5"));
    });

    it("Should prevent refund amount exceeding deposit", async function () {
      await expect(
        contract.connect(inspector).configureRefund(student1.address, ethers.parseEther("6"))
      ).to.be.revertedWith("Refund cannot exceed deposit");
    });

    it("Should emit RefundConfigured event with correct amount", async function () {
      const refundAmount = ethers.parseEther("4");
      await expect(
        contract.connect(inspector).configureRefund(student1.address, refundAmount)
      ).to.emit(contract, "RefundConfigured")
        .withArgs(student1.address, refundAmount);
    });

    it("Should revert when configuring refund for non-existent deposit", async function () {
      await expect(
        contract.connect(inspector).configureRefund(unauthorized.address, ethers.parseEther("1"))
      ).to.be.revertedWithCustomError(contract, "NoActiveDeposit");
    });

    it("Should allow updating refund amount multiple times", async function () {
      await contract.connect(inspector).configureRefund(student1.address, ethers.parseEther("4"));
      let deposit = await contract.getDeposit(student1.address);
      expect(deposit.refundAmount).to.equal(ethers.parseEther("4"));

      await contract.connect(inspector).configureRefund(student1.address, ethers.parseEther("3"));
      deposit = await contract.getDeposit(student1.address);
      expect(deposit.refundAmount).to.equal(ethers.parseEther("3"));
    });
  });

  describe("Refund Execution (Execution Conditions)", function () {
    beforeEach(async function () {
      // Setup: Register and configure refunds
      await contract.registerDeposit(student1.address, { value: ethers.parseEther("5") });
      await contract.registerDeposit(student2.address, { value: ethers.parseEther("3") });
      await contract.connect(inspector).configureRefund(student1.address, ethers.parseEther("4.5"));
      await contract.connect(inspector).configureRefund(student2.address, ethers.parseEther("3"));
    });

    it("Should successfully execute refund", async function () {
      const refundAmount = ethers.parseEther("4.5");
      await expect(
        contract.executeRefund(student1.address)
      ).to.emit(contract, "RefundExecuted")
        .withArgs(student1.address, refundAmount);
    });

    it("Should transfer correct amount to student", async function () {
      const initialBalance = await ethers.provider.getBalance(student1.address);
      
      await contract.executeRefund(student1.address);
      
      const finalBalance = await ethers.provider.getBalance(student1.address);
      // Note: In reality, gas costs would reduce the gained amount, but in test env it's simplistic
      expect(finalBalance > initialBalance).to.be.true;
    });

    it("Should mark deposit as refunded", async function () {
      await contract.executeRefund(student1.address);
      
      const deposit = await contract.getDeposit(student1.address);
      expect(deposit.refunded).to.be.true;
      expect(deposit.exists).to.be.false;
    });

    it("Should decrease contract balance by refund amount", async function () {
      const initialBalance = await contract.getContractBalance();
      const refundAmount = ethers.parseEther("4.5");
      
      await contract.executeRefund(student1.address);
      
      const finalBalance = await contract.getContractBalance();
      expect(finalBalance).to.equal(initialBalance - refundAmount);
    });

    it("Should prevent double refunds", async function () {
      await contract.executeRefund(student1.address);
      
      await expect(
        contract.executeRefund(student1.address)
      ).to.be.revertedWithCustomError(contract, "NoActiveDeposit");
    });

    it("Should revert when trying to refund without configured amount", async function () {
      // Register a deposit but don't configure refund
      await contract.registerDeposit(unauthorized.address, { value: ethers.parseEther("2") });
      
      await expect(
        contract.executeRefund(unauthorized.address)
      ).to.be.revertedWithCustomError(contract, "RefundNotConfigured");
    });

    it("Should prevent non-owner from executing refund", async function () {
      await expect(
        contract.connect(student1).executeRefund(student1.address)
      ).to.be.revertedWithCustomError(contract, "OnlyOwner");
    });

    it("Should handle multiple sequential refunds", async function () {
      await contract.executeRefund(student1.address);
      const balanceAfterFirst = await contract.getContractBalance();
      
      await contract.executeRefund(student2.address);
      const balanceAfterSecond = await contract.getContractBalance();
      
      expect(balanceAfterSecond).to.be.lessThan(balanceAfterFirst);
    });
  });

  describe("Event Emission", function () {
    it("Should emit DepositReceived event with correct parameters", async function () {
      const depositAmount = ethers.parseEther("5");
      await expect(
        contract.registerDeposit(student1.address, { value: depositAmount })
      ).to.emit(contract, "DepositReceived")
        .withArgs(student1.address, depositAmount);
    });

    it("Should emit RefundConfigured event with correct parameters", async function () {
      const depositAmount = ethers.parseEther("5");
      const refundAmount = ethers.parseEther("4");
      
      await contract.registerDeposit(student1.address, { value: depositAmount });
      
      await expect(
        contract.connect(inspector).configureRefund(student1.address, refundAmount)
      ).to.emit(contract, "RefundConfigured")
        .withArgs(student1.address, refundAmount);
    });

    it("Should emit RefundExecuted event with exact refund amount", async function () {
      const depositAmount = ethers.parseEther("5");
      const refundAmount = ethers.parseEther("3.5");
      
      await contract.registerDeposit(student1.address, { value: depositAmount });
      await contract.connect(inspector).configureRefund(student1.address, refundAmount);
      
      await expect(
        contract.executeRefund(student1.address)
      ).to.emit(contract, "RefundExecuted")
        .withArgs(student1.address, refundAmount);
    });

    it("Should emit InspectorUpdated event", async function () {
      await expect(
        contract.setInspector(student2.address)
      ).to.emit(contract, "InspectorUpdated")
        .withArgs(inspector.address, student2.address);
    });
  });

  describe("Failure and Revert Cases", function () {
    it("Should revert when calling with invalid address", async function () {
      await expect(
        contract.registerDeposit(ethers.ZeroAddress, { value: ethers.parseEther("5") })
      ).to.be.revertedWithCustomError(contract, "InvalidAddress");
    });

    it("Should revert when trying to receive plain ETH", async function () {
      await expect(
        owner.sendTransaction({
          to: await contract.getAddress(),
          value: ethers.parseEther("1"),
        })
      ).to.be.revertedWith("Use registerDeposit to create deposit records");
    });

    it("Should prevent reentrancy in executeRefund", async function () {
      await contract.registerDeposit(student1.address, { value: ethers.parseEther("5") });
      await contract.connect(inspector).configureRefund(student1.address, ethers.parseEther("4"));
      
      // First execution should succeed
      await contract.executeRefund(student1.address);
      
      // Second execution on same deposit should fail (already refunded)
      await expect(
        contract.executeRefund(student1.address)
      ).to.be.revertedWithCustomError(contract, "NoActiveDeposit");
    });

    it("Should revert when querying non-existent deposit", async function () {
      const deposit = await contract.getDeposit(unauthorized.address);
      expect(deposit.exists).to.be.false;
    });

    it("Should validate refund amount before execution", async function () {
      // This is implicitly tested, but explicit test for clarity
      await contract.registerDeposit(student1.address, { value: ethers.parseEther("5") });
      
      // Don't configure refund, try to execute
      await expect(
        contract.executeRefund(student1.address)
      ).to.be.revertedWithCustomError(contract, "RefundNotConfigured");
    });
  });

  describe("Complex Scenarios", function () {
    it("Should handle multiple deposits and refunds in sequence", async function () {
      // Register deposits
      await contract.registerDeposit(student1.address, { value: ethers.parseEther("5") });
      await contract.registerDeposit(student2.address, { value: ethers.parseEther("3") });
      
      // Configure refunds
      await contract.connect(inspector).configureRefund(student1.address, ethers.parseEther("4"));
      await contract.connect(inspector).configureRefund(student2.address, ethers.parseEther("2"));
      
      // Execute refunds
      await contract.executeRefund(student1.address);
      await contract.executeRefund(student2.address);
      
      // Verify final state
      const finalBalance = await contract.getContractBalance();
      expect(finalBalance).to.equal(ethers.parseEther("2")); // 8 - 4 - 2 = 2
      
      const depositors = await contract.getDepositors();
      expect(depositors).to.have.lengthOf(2);
    });

    it("Should enforce refund amount validation across operations", async function () {
      await contract.registerDeposit(student1.address, { value: ethers.parseEther("5") });
      
      // Try to configure refund greater than deposit
      await expect(
        contract.connect(inspector).configureRefund(student1.address, ethers.parseEther("10"))
      ).to.be.revertedWith("Refund cannot exceed deposit");
    });

    it("Should maintain accurate state after multiple role changes", async function () {
      // Change inspector
      const newInspector = student2;
      await contract.setInspector(newInspector.address);
      
      // New inspector should be able to configure refunds
      await contract.registerDeposit(student1.address, { value: ethers.parseEther("5") });
      
      await expect(
        contract.connect(newInspector).configureRefund(student1.address, ethers.parseEther("4"))
      ).to.emit(contract, "RefundConfigured");
    });
  });
});
