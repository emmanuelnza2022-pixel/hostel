import { network } from "hardhat";

async function main() {
  const { ethers } = await network.connect();
  
  const networkName = network.name;
  const [deployer] = await ethers.getSigners();

  console.log("Deploying contracts with account:", deployer.address);
  console.log("Network:", networkName);

  const contract = await ethers.deployContract("CampusHostelDepositProtection", [ethers.ZeroAddress]);

  console.log("CampusHostelDepositProtection deployed to:", await contract.getAddress());
  console.log("Deployment successful!");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
