import { network } from "hardhat";

async function main() {
  const { ethers } = await network.connect();
  
  console.log("\n========================================");
  console.log("Campus Hostel Deposit Protection Demo");
  console.log("========================================\n");

  // Get signers
  const [owner, inspector, student1, student2] = await ethers.getSigners();
  
  console.log("Deploying contract...");
  console.log("Owner:", owner.address);
  console.log("Inspector:", inspector.address);
  console.log("Student 1:", student1.address);
  console.log("Student 2:", student2.address);

  // ============= DEPLOYMENT =============
  const contract = await ethers.deployContract("CampusHostelDepositProtection", [inspector.address]);
  const contractAddress = await contract.getAddress();
  
  console.log("\n✅ CONTRACT DEPLOYED");
  console.log("   Address:", contractAddress);

  // ============= STATE-CHANGING: Register Deposit for Student 1 =============
  console.log("\n--- STATE-CHANGING TRANSACTION 1: Register Deposit ---");
  const depositAmount1 = ethers.parseEther("5.0");
  console.log(`Registering deposit for student1: ${ethers.formatEther(depositAmount1)} ETH`);
  
  const tx1 = await contract.registerDeposit(student1.address, { value: depositAmount1 });
  const receipt1 = await tx1.wait();
  
  console.log("✅ Deposit registered");
  console.log("   Transaction hash:", tx1.hash);
  console.log("   Block number:", receipt1?.blockNumber);

  // ============= STATE-CHANGING: Register Deposit for Student 2 =============
  console.log("\n--- STATE-CHANGING TRANSACTION 2: Register Deposit ---");
  const depositAmount2 = ethers.parseEther("3.0");
  console.log(`Registering deposit for student2: ${ethers.formatEther(depositAmount2)} ETH`);
  
  const tx2 = await contract.registerDeposit(student2.address, { value: depositAmount2 });
  const receipt2 = await tx2.wait();
  
  console.log("✅ Deposit registered");
  console.log("   Transaction hash:", tx2.hash);

  // ============= READ OPERATION 1: Get Contract Balance =============
  console.log("\n--- READ OPERATION 1: Contract Balance ---");
  const balance = await contract.getContractBalance();
  console.log("✅ Current contract balance:", ethers.formatEther(balance), "ETH");

  // ============= STATE-CHANGING: Configure Refund for Student 1 =============
  console.log("\n--- STATE-CHANGING TRANSACTION 3: Configure Refund ---");
  const refundAmount1 = ethers.parseEther("4.5"); // Partial refund, deduct for damages
  console.log(`Inspector setting refund for student1: ${ethers.formatEther(refundAmount1)} ETH`);
  
  const tx3 = await contract.connect(inspector).configureRefund(student1.address, refundAmount1);
  const receipt3 = await tx3.wait();
  
  console.log("✅ Refund configured");
  console.log("   Transaction hash:", tx3.hash);

  // ============= STATE-CHANGING: Configure Refund for Student 2 =============
  console.log("\n--- STATE-CHANGING TRANSACTION 4: Configure Refund ---");
  const refundAmount2 = ethers.parseEther("3.0"); // Full refund
  console.log(`Inspector setting refund for student2: ${ethers.formatEther(refundAmount2)} ETH`);
  
  const tx4 = await contract.connect(inspector).configureRefund(student2.address, refundAmount2);
  await tx4.wait();
  
  console.log("✅ Refund configured");
  console.log("   Transaction hash:", tx4.hash);

  // ============= READ OPERATION 2: Get Deposit Details for Student 1 =============
  console.log("\n--- READ OPERATION 2: Deposit Details (Student 1) ---");
  const { amount, refundAmount, timestamp, refunded, exists } = await contract.getDeposit(student1.address);
  console.log("✅ Retrieved deposit details:");
  console.log("   Original amount:", ethers.formatEther(amount), "ETH");
  console.log("   Configured refund:", ethers.formatEther(refundAmount), "ETH");
  console.log("   Deposit timestamp:", new Date(Number(timestamp) * 1000).toISOString());
  console.log("   Refunded:", refunded);
  console.log("   Exists:", exists);

  // ============= READ OPERATION 3: Get Deposit Details for Student 2 =============
  console.log("\n--- READ OPERATION 3: Deposit Details (Student 2) ---");
  const deposit2 = await contract.getDeposit(student2.address);
  console.log("✅ Retrieved deposit details:");
  console.log("   Original amount:", ethers.formatEther(deposit2.amount), "ETH");
  console.log("   Configured refund:", ethers.formatEther(deposit2.refundAmount), "ETH");

  // ============= STATE-CHANGING: Execute Refund for Student 1 =============
  console.log("\n--- STATE-CHANGING TRANSACTION 5: Execute Refund ---");
  console.log("Owner executing refund for student1...");
  
  const tx5 = await contract.executeRefund(student1.address);
  const receipt5 = await tx5.wait();
  
  console.log("✅ Refund executed");
  console.log("   Transaction hash:", tx5.hash);
  console.log("   Gas used:", receipt5?.gasUsed.toString());

  // ============= STATE-CHANGING: Execute Refund for Student 2 =============
  console.log("\n--- STATE-CHANGING TRANSACTION 6: Execute Refund ---");
  console.log("Owner executing refund for student2...");
  
  const tx6 = await contract.executeRefund(student2.address);
  const receipt6 = await tx6.wait();
  
  console.log("✅ Refund executed");
  console.log("   Transaction hash:", tx6.hash);

  // ============= READ OPERATION 4: Final Contract Balance =============
  console.log("\n--- READ OPERATION 4: Final Contract Balance ---");
  const finalBalance = await contract.getContractBalance();
  console.log("✅ Final contract balance:", ethers.formatEther(finalBalance), "ETH");

  // ============= READ OPERATION 5: Get All Depositors =============
  console.log("\n--- READ OPERATION 5: List of Depositors ---");
  const depositors = await contract.getDepositors();
  console.log("✅ Registered depositors:");
  depositors.forEach((addr, i) => {
    console.log(`   ${i + 1}. ${addr}`);
  });

  // ============= EVENT HISTORY =============
  console.log("\n========================================");
  console.log("EVENT EMISSION EVIDENCE");
  console.log("========================================");

  // Listen for and display all events from the deployment
  const allEvents = await contract.queryFilter(contract.filters.DepositReceived(), 0, "latest");
  console.log("\n📢 DepositReceived Events:");
  allEvents.forEach((event, i) => {
    console.log(`   Event ${i + 1}:`);
    console.log(`     Student: ${event.args[0]}`);
    console.log(`     Amount: ${ethers.formatEther(event.args[1])} ETH`);
    console.log(`     Block: ${event.blockNumber}`);
  });

  const refundConfiguredEvents = await contract.queryFilter(contract.filters.RefundConfigured(), 0, "latest");
  console.log("\n📢 RefundConfigured Events:");
  refundConfiguredEvents.forEach((event, i) => {
    console.log(`   Event ${i + 1}:`);
    console.log(`     Student: ${event.args[0]}`);
    console.log(`     Refund Amount: ${ethers.formatEther(event.args[1])} ETH`);
  });

  const refundExecutedEvents = await contract.queryFilter(contract.filters.RefundExecuted(), 0, "latest");
  console.log("\n📢 RefundExecuted Events:");
  refundExecutedEvents.forEach((event, i) => {
    console.log(`   Event ${i + 1}:`);
    console.log(`     Student: ${event.args[0]}`);
    console.log(`     Refund Amount: ${ethers.formatEther(event.args[1])} ETH`);
  });

  console.log("\n========================================");
  console.log("✅ DEMO COMPLETED SUCCESSFULLY");
  console.log("========================================\n");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
