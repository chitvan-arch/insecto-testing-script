import dotenv from "dotenv";
dotenv.config();

import fs from "fs";
import path from "path";
import axios from "axios";
import FormData from "form-data";

const DATASET_DIR = "./unknown_dataset";
const API_URL = "http://localhost:3000/ai/identify";
const AUTH_TOKEN = process.env.AUTH_TOKEN;
const USE_LOCATION = true;

function reciprocalRank(rank) {
  if (rank === -1) return 0;
  return 1 / rank;
}

function getGenus(canonicalName) {
  if (!canonicalName) return null;
  return canonicalName.split("_")[0];
}

function mean(arr) {
  if (!arr.length) return 0;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

function median(arr) {
  if (!arr.length) return 0;

  const sorted = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);

  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }

  return sorted[mid];
}

async function identifyImage(imagePath, geo = null) {

  const form = new FormData();

  form.append(
    "files",
    fs.createReadStream(imagePath)
  );
  if (
    USE_LOCATION &&
    geo?.lat != null &&
    geo?.lon != null
  ) {

    form.append("lat", geo.lat);
    form.append("lon", geo.lon);
  }
  const res = await axios.post(API_URL, form, {
    headers: {
      ...form.getHeaders(),
      Authorization: `Bearer ${AUTH_TOKEN}`
    },
    maxBodyLength: Infinity,
    maxContentLength: Infinity
  });

  return res.data;
}

async function main() {

  const metadata = JSON.parse(
    fs.readFileSync(
      path.join(DATASET_DIR, "metadata-unknown.json")
    )
  );

  const stats = {
    total: 0,
    failed: 0,
    notFound: 0,

    top1: 0,
    top3: 0,
    top5: 0,

    genusTop1: 0,
    genusTop5: 0,

    annRecall: 0,

    mrr: 0,

    ranks: [],
    confidenceGaps: [],

    perGenus: {},
    hardSpecies: {},
    confusion: {},
    uniqueGeneraCounts: [],
    genusRanks: []
  };

  const detailedResults = [];

  for (let i = 0; i < metadata.length; i++) {

    const item = metadata[i];

    console.log(
      `\n[${i + 1}/${metadata.length}] ${item.canonicalName}`
    );

    try {
      const geo =
        USE_LOCATION &&
          item.lat != null &&
          item.lon != null
          ? {
            lat: item.lat,
            lon: item.lon
          }
          : null;
      const response = await identifyImage(item.localPath, geo);

      const matches =
        response?.data?.matches || [];

      const predictions = matches.map(
        m => m.canonicalName
      );

      const rank = predictions.indexOf(
        item.canonicalName
      );

      const actualRank =
        rank === -1 ? null : rank + 1;

      const trueGenus =
        getGenus(item.canonicalName);

      const predictedTop1 =
        predictions[0] || null;

      const predictedGenusTop1 =
        getGenus(predictedTop1);

      const predictedGeneraTop5 =
        [
          ...new Set(
            predictions
              .slice(0, 5)
              .map(getGenus)
          )
        ];

      const uniqueGeneraCount =
        predictedGeneraTop5.length;

      const genusRank =
        predictedGeneraTop5.indexOf(trueGenus);

      const actualGenusRank =
        genusRank === -1
          ? null
          : genusRank + 1;

      const top1Score =
        matches?.[0]?.similarityScore || null;

      const top2Score =
        matches?.[1]?.similarityScore || null;

      const confidenceGap =
        top1Score != null &&
          top2Score != null
          ? top1Score - top2Score
          : null;

      const annResults =
        response?.data?.debug?.annResults || [];

      const annContainedCorrect =
        annResults.includes(item.canonicalName);

      stats.total++;
      stats.uniqueGeneraCounts.push(
        uniqueGeneraCount
      );

      if (actualGenusRank) {
        stats.genusRanks.push(
          actualGenusRank
        );
      }
      // Top-K metrics
      if (actualRank === 1) stats.top1++;
      if (actualRank && actualRank <= 3) stats.top3++;
      if (actualRank && actualRank <= 5) stats.top5++;

      // Genus metrics
      const genusCorrectTop1 =
        actualGenusRank === 1;

      const genusCorrectTop5 =
        actualGenusRank &&
        actualGenusRank <= 5;

      if (genusCorrectTop1) {
        stats.genusTop1++;
      }

      if (genusCorrectTop5) {
        stats.genusTop5++;
      }

      // ANN recall
      if (annContainedCorrect) {
        stats.annRecall++;
      }

      // MRR
      if (actualRank) {
        stats.mrr += reciprocalRank(actualRank);
        stats.ranks.push(actualRank);
      } else {
        stats.notFound++;
      }

      // Confidence gap
      if (confidenceGap != null) {
        stats.confidenceGaps.push(confidenceGap);
      }

      // Per-genus metrics
      if (!stats.perGenus[trueGenus]) {
        stats.perGenus[trueGenus] = {
          total: 0,
          top1: 0,
          top5: 0
        };
      }

      stats.perGenus[trueGenus].total++;

      if (actualRank === 1) {
        stats.perGenus[trueGenus].top1++;
      }

      if (actualRank && actualRank <= 5) {
        stats.perGenus[trueGenus].top5++;
      }

      // Hard species
      if (!actualRank) {
        stats.hardSpecies[item.canonicalName] =
          (stats.hardSpecies[item.canonicalName] || 0) + 1;
      }

      // Confusion matrix
      if (
        predictedTop1 &&
        predictedTop1 !== item.canonicalName
      ) {

        if (!stats.confusion[item.canonicalName]) {
          stats.confusion[item.canonicalName] = {};
        }

        stats.confusion[item.canonicalName][predictedTop1] =
          (stats.confusion[item.canonicalName][predictedTop1] || 0) + 1;
      }

      detailedResults.push({
        image: item.localPath,
        trueInsect: item.canonicalName,
        predictedInsect: predictedTop1,
        rank: actualRank,
        top1Score,
        top2Score,
        confidenceGap,
        genusCorrectTop1,
        genusCorrectTop5,
        annContainedCorrect,
        trueGenus,
        predictedGenusTop1,
        predictedGeneraTop5,
        uniqueGeneraCount,
        genusRank: actualGenusRank,
        predictions,
        scores: matches.map(m => ({
          canonicalName: m.canonicalName,
          score: m.similarityScore
        })),
        gbifCity: item.gbifCity || null,
        gbifState: item.gbifState || null,
        gbifCountry: item.gbifCountry || null,
        lat: geo?.lat || null,
        lon: geo?.lon || null,
      });

      console.log({
        rank: actualRank || "NOT_FOUND",
        predicted: predictedTop1,
        genusCorrectTop1,
        genusRank: actualGenusRank,
        uniqueGeneraCount,
        annContainedCorrect,
        top1Score,
        confidenceGap,
        city: item.gbifCity || null,
        state: item.gbifState || null,
        country: item.gbifCountry || null,
        lat: geo?.lat || null,
        lon: geo?.lon || null,
      });

    } catch (err) {

      stats.failed++;

      console.error(err.message);
    }
  }

  const averageRank =
    stats.ranks.length
      ? mean(stats.ranks)
      : null;

  const medianRank =
    stats.ranks.length
      ? median(stats.ranks)
      : null;

  const finalStats = {

    total: stats.total,

    failed: stats.failed,

    notFound: stats.notFound,

    top1Accuracy:
      (
        (stats.top1 / stats.total) * 100
      ).toFixed(2),

    top3Accuracy:
      (
        (stats.top3 / stats.total) * 100
      ).toFixed(2),

    top5Accuracy:
      (
        (stats.top5 / stats.total) * 100
      ).toFixed(2),

    genusTop1Accuracy:
      (
        (stats.genusTop1 / stats.total) * 100
      ).toFixed(2),

    genusTop5Accuracy:
      (
        (stats.genusTop5 / stats.total) * 100
      ).toFixed(2),

    averageUniqueGeneraTop5:
      mean(
        stats.uniqueGeneraCounts
      ).toFixed(2),

    averageGenusRank:
      stats.genusRanks.length
        ? mean(stats.genusRanks).toFixed(2)
        : null,

    annRecall:
      (
        (stats.annRecall / stats.total) * 100
      ).toFixed(2),

    meanReciprocalRank:
      (
        stats.mrr / stats.total
      ).toFixed(4),

    averageRank:
      averageRank
        ? averageRank.toFixed(2)
        : null,

    medianRank:
      medianRank
        ? medianRank.toFixed(2)
        : null,

    averageConfidenceGap:
      mean(stats.confidenceGaps).toFixed(4)
  };

  // Per-genus analytics
  const genusAnalytics = Object.entries(
    stats.perGenus
  )
    .map(([genus, data]) => ({
      genus,
      total: data.total,

      top1Accuracy:
        (
          (data.top1 / data.total) * 100
        ).toFixed(2),

      top5Accuracy:
        (
          (data.top5 / data.total) * 100
        ).toFixed(2)
    }))
    .sort(
      (a, b) =>
        parseFloat(b.top1Accuracy) -
        parseFloat(a.top1Accuracy)
    );

  // Hardest species
  const hardestSpecies = Object.entries(
    stats.hardSpecies
  )
    .map(([species, failures]) => ({
      species,
      failures
    }))
    .sort((a, b) => b.failures - a.failures)
    .slice(0, 50);

  // Save files
  fs.writeFileSync(
    "./evaluation_results.json",
    JSON.stringify({
      finalStats,
      detailedResults
    }, null, 2)
  );

  fs.writeFileSync(
    "./per_genus_accuracy.json",
    JSON.stringify(
      genusAnalytics,
      null,
      2
    )
  );

  fs.writeFileSync(
    "./hard_species.json",
    JSON.stringify(
      hardestSpecies,
      null,
      2
    )
  );

  fs.writeFileSync(
    "./confusion_matrix.json",
    JSON.stringify(
      stats.confusion,
      null,
      2
    )
  );

  // TERMINAL ANALYTICS

  console.log(
    "\n======================================"
  );
  console.log(
    "========== FINAL RESULTS ============="
  );
  console.log(
    "======================================\n"
  );

  console.table(finalStats);

  console.log(
    "\n========== TOP HARD SPECIES ==========\n"
  );

  console.table(
    hardestSpecies.slice(0, 20)
  );

  console.log(
    "\n========== WORST GENERA ==============\n"
  );

  console.table(
    genusAnalytics
      .sort(
        (a, b) =>
          parseFloat(a.top1Accuracy) -
          parseFloat(b.top1Accuracy)
      )
      .slice(0, 20)
  );

  console.log(
    "\n========== BEST GENERA ===============\n"
  );

  console.table(
    genusAnalytics
      .sort(
        (a, b) =>
          parseFloat(b.top1Accuracy) -
          parseFloat(a.top1Accuracy)
      )
      .slice(0, 20)
  );

  console.log(
    "\n========== ANALYSIS ==================\n"
  );

  if (
    parseFloat(finalStats.annRecall) <
    parseFloat(finalStats.top1Accuracy)
  ) {

    console.log(
      "ANN retrieval is bottlenecking performance."
    );
  }

  if (
    parseFloat(finalStats.annRecall) >
    parseFloat(finalStats.top1Accuracy)
  ) {

    console.log(
      "Reranking is bottlenecking performance."
    );
  }

  console.log(
    "\nSaved:\n" +
    "- evaluation_results.json\n" +
    "- per_genus_accuracy.json\n" +
    "- hard_species.json\n" +
    "- confusion_matrix.json\n"
  );
}

main().catch(console.error);