// updateEvaluationMetadata.js

import fs from "fs";
import path from "path";
import mongoose from "mongoose";
import dotenv from "dotenv";
import Archetype from "../archetype.js";
dotenv.config();
const DATASET_DIR = "./unknown_dataset";

const METADATA_PATH = path.join(
  DATASET_DIR,
  "metadata-unknown-1.json"
);

const CITIES_PATH = path.join(
  process.cwd(),
  "constants/cities15000.txt"
);

const ADMIN1_PATH = path.join(
  process.cwd(),
  "constants/admin1CodesASCII.txt"
);

// ----------------------------
// MONGODB
// ----------------------------

await mongoose.connect(
  process.env.MONGO_URL
);

// ----------------------------
// LOAD GEO FILES
// ----------------------------

const admin1Map = new Map();

const adminLines = fs
  .readFileSync(ADMIN1_PATH, "utf8")
  .split("\n");

for (const line of adminLines) {

  const parts = line.split("\t");

  if (parts.length < 2) continue;

  admin1Map.set(parts[0], parts[1]);
}

const cityMap = new Map();

const cityLines = fs
  .readFileSync(CITIES_PATH, "utf8")
  .split("\n");

for (const line of cityLines) {

  const p = line.split("\t");

  if (p.length < 11) continue;

  const city = p[1]?.trim();

  if (!city) continue;

  const countryCode = p[8];
  const admin1 = p[10];

  const key =
    city.toLowerCase();

  if (!cityMap.has(key)) {
    cityMap.set(key, []);
  }

  cityMap.get(key).push({
    city,
    lat: parseFloat(p[4]),
    lon: parseFloat(p[5]),
    countryCode,
    state:
      admin1Map.get(
        `${countryCode}.${admin1}`
      ) || null
  });
}

console.log(
  `Loaded ${cityMap.size} cities`
);

// ----------------------------
// LOAD METADATA
// ----------------------------

const metadata = JSON.parse(
  fs.readFileSync(
    METADATA_PATH,
    "utf8"
  )
);

console.log(
  `Loaded ${metadata.length} metadata items`
);

// ----------------------------
// FETCH ALL SPECIES
// ----------------------------

const canonicalNames = metadata.map(
  m => m.canonicalName
);

const docs = await Archetype.find(
  {
    canonicalName: {
      $in: canonicalNames
    }
  },
  {
    canonicalName: 1,
    gbifCity: 1,
    gbifState: 1,
    gbifCountry: 1
  }
).lean();

// ----------------------------
// BUILD GEO MAP
// ----------------------------

const map = new Map();

for (const doc of docs) {

  const city =
    Array.isArray(doc.gbifCity) &&
    doc.gbifCity.length
      ? doc.gbifCity[0]
      : null;

  const state =
    Array.isArray(doc.gbifState) &&
    doc.gbifState.length
      ? doc.gbifState[0]
      : null;

  const country =
    Array.isArray(doc.gbifCountry) &&
    doc.gbifCountry.length
      ? doc.gbifCountry[0]
      : null;

  if (!city) {
    continue;
  }

  const candidates =
    cityMap.get(
      city.toLowerCase()
    ) || [];

  let match = null;

  // Match by state first
  if (state) {

    match = candidates.find(c =>
      c.state &&
      c.state.toLowerCase() ===
      state.toLowerCase()
    );
  }

  // Fallback to first city match
  if (!match && candidates.length) {
    match = candidates[0];
  }

  map.set(doc.canonicalName, {
    gbifCity: city,
    gbifState:
      match?.state || state || null,
    gbifCountry:
      country || null,
    lat:
      match?.lat || null,
    lon:
      match?.lon || null
  });
}

// ----------------------------
// UPDATE METADATA
// ----------------------------

const updated = metadata.map(
  item => {

    const geo =
      map.get(
        item.canonicalName
      ) || {};

    return {
      ...item,
      gbifCity:
        geo.gbifCity || null,
      gbifState:
        geo.gbifState || null,
      gbifCountry:
        geo.gbifCountry || null,
      lat:
        geo.lat || null,
      lon:
        geo.lon || null
    };
  }
);

// ----------------------------
// SAVE
// ----------------------------

fs.writeFileSync(
  METADATA_PATH,
  JSON.stringify(
    updated,
    null,
    2
  )
);

console.log(
  `Updated metadata-unknown-1.json with geo data`
);

process.exit(0);