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

  const metadata = JSON.parse(
    fs.readFileSync(
      path.join(DATASET_DIR, "metadata.json")
    )
  );

  const canonicalNames =
    metadata.map(x => x.canonicalName);

  console.log(
    `Checking ${canonicalNames.length} insects...`
  );

  const docs = await Archetype.find(
    {
      canonicalName: {
        $in: canonicalNames
      }
    },
    {
      canonicalName: 1,
      isMicroscopic: 1,
      genusVisibilityTag: 1,
      scientificName: 1
    }
  ).lean();

  const microscopic = docs.filter(
    d =>
      d.isMicroscopic === true ||
      d.genusVisibilityTag === "microscopic"
  );

  const macroscopic = docs.filter(
    d =>
      d.isMicroscopic !== true &&
      d.genusVisibilityTag !== "microscopic"
  );

  console.log(
    "\n=================================="
  );

  console.log(
    `Total dataset insects: ${docs.length}`
  );

  console.log(
    `Macroscopic: ${macroscopic.length}`
  );

  console.log(
    `Microscopic: ${microscopic.length}`
  );

  console.log(
    "==================================\n"
  );

  if (microscopic.length) {

    console.log(
      "Microscopic insects found:\n"
    );

    console.table(
      microscopic.slice(0, 50).map(x => ({
        canonicalName: x.canonicalName,
        scientificName: x.scientificName,
        isMicroscopic: x.isMicroscopic,
        genusVisibilityTag:
          x.genusVisibilityTag
      }))
    );
  }

  fs.writeFileSync(
    "./microscopic_insects.json",
    JSON.stringify(
      microscopic,
      null,
      2
    )
  );

  fs.writeFileSync(
    "./macroscopic_insects.json",
    JSON.stringify(
      macroscopic,
      null,
      2
    )
  );

  const filteredMetadata =
    metadata.filter(item => {

      const found = microscopic.find(
        m =>
          m.canonicalName ===
          item.canonicalName
      );

      return !found;
    });

  fs.writeFileSync(
    "./evaluation_dataset/metadata_filtered.json",
    JSON.stringify(
      filteredMetadata,
      null,
      2
    )
  );

  console.log(
    "\nSaved:\n" +
    "- microscopic_insects.json\n" +
    "- macroscopic_insects.json\n" +
    "- metadata_filtered.json\n"
  );

  await mongoose.disconnect();
}

main().catch(console.error);