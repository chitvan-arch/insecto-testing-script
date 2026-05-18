// generateUnknownMetadata.js

import fs from "fs";
import path from "path";

const DATASET_DIR = "./unknown_dataset";

function getAllImages(dirPath) {

  const files = [];

  const entries = fs.readdirSync(
    dirPath,
    { withFileTypes: true }
  );

  for (const entry of entries) {

    const fullPath = path.join(
      dirPath,
      entry.name
    );

    if (entry.isDirectory()) {

      files.push(
        ...getAllImages(fullPath)
      );

    } else {

      const lower =
        entry.name.toLowerCase();

      if (
        lower.endsWith(".jpg") ||
        lower.endsWith(".jpeg") ||
        lower.endsWith(".png") ||
        lower.endsWith(".webp")
      ) {

        files.push(fullPath);
      }
    }
  }

  return files;
}

const imagePaths =
  getAllImages(DATASET_DIR);

console.log(
  `Found ${imagePaths.length} images`
);

const metadata = imagePaths.map(
  imagePath => {

    const normalized =
      imagePath.replace(/\\/g, "/");

    const parts =
      normalized.split("/");

    const canonicalName =
      parts[1];

    return {
      canonicalName,
      localPath: normalized,

      // placeholders
      gbifCity: null,
      gbifState: null,
      gbifCountry: null,
      lat: null,
      lon: null
    };
  }
);

fs.writeFileSync(
  path.join(
    DATASET_DIR,
    "metadata-unknown-1.json"
  ),
  JSON.stringify(metadata, null, 2)
);

console.log(
  `Created metadata-unknown.json with ${metadata.length} entries`
);