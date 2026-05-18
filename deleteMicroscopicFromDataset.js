import dotenv from "dotenv";
dotenv.config();

import fs from "fs";
import path from "path";
import mongoose from "mongoose";

import Archetype from "../archetype.js"; // adjust path

const DATASET_DIR = "./evaluation_dataset";

async function main() {

  await mongoose.connect(process.env.MONGO_URL);

  console.log("Connected to MongoDB");

  const metadataPath =
    path.join(DATASET_DIR, "metadata.json");

  const metadata = JSON.parse(
    fs.readFileSync(metadataPath)
  );

  const canonicalNames =
    metadata.map(x => x.canonicalName);

  const docs = await Archetype.find(
    {
      canonicalName: {
        $in: canonicalNames
      }
    },
    {
      canonicalName: 1,
      isMicroscopic: 1,
      genusVisibilityTag: 1
    }
  ).lean();

  const microscopic = docs.filter(
    d =>
      d.isMicroscopic === true ||
      d.genusVisibilityTag === "microscopic"
  );

  console.log(
    `Found ${microscopic.length} microscopic insects`
  );

  let deletedFolders = 0;

  for (const insect of microscopic) {

    const folderPath = path.join(
      DATASET_DIR,
      insect.canonicalName
    );

    if (fs.existsSync(folderPath)) {

      fs.rmSync(folderPath, {
        recursive: true,
        force: true
      });

      deletedFolders++;

      console.log(
        `Deleted folder: ${insect.canonicalName}`
      );
    }
  }

  // Also create cleaned metadata
  const microscopicSet = new Set(
    microscopic.map(x => x.canonicalName)
  );

  const filteredMetadata =
    metadata.filter(
      x => !microscopicSet.has(x.canonicalName)
    );

  fs.writeFileSync(
    path.join(
      DATASET_DIR,
      "metadata_filtered.json"
    ),
    JSON.stringify(
      filteredMetadata,
      null,
      2
    )
  );

  console.log(
    "\n================================="
  );

  console.log(
    `Deleted folders: ${deletedFolders}`
  );

  console.log(
    `Remaining dataset items: ${filteredMetadata.length}`
  );

  console.log(
    "=================================\n"
  );

  console.log(
    "Saved metadata_filtered.json"
  );

  await mongoose.disconnect();
}

main().catch(console.error);