import fs from 'fs';
import path from 'path';
import { Storage } from '@google-cloud/storage';

const storage = new Storage();

const BUCKET_NAME = 'insects-data';
const PREFIX = 'insects-images/';
const SAMPLE_SIZE = 1000;
const OUTPUT_DIR = './evaluation_dataset';

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

async function main() {

  if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  }

  console.log('Fetching file list from GCS...');

  const [files] = await storage
    .bucket(BUCKET_NAME)
    .getFiles({ prefix: PREFIX });

  const imageFiles = files.filter(file => {
    const name = file.name.toLowerCase();

    return (
      name.endsWith('.jpg') ||
      name.endsWith('.jpeg') ||
      name.endsWith('.png') ||
      name.endsWith('.webp')
    );
  });

  console.log(`Found ${imageFiles.length} image files`);

  shuffle(imageFiles);

  const selected = imageFiles.slice(0, SAMPLE_SIZE);

  const metadata = [];

  for (let i = 0; i < selected.length; i++) {

    const file = selected[i];

    const relativePath = file.name.replace(PREFIX, '');

    const localPath = path.join(OUTPUT_DIR, relativePath);

    fs.mkdirSync(path.dirname(localPath), {
      recursive: true
    });

    console.log(`[${i + 1}/${selected.length}] Downloading ${file.name}`);

    await file.download({
      destination: localPath
    });

    const canonicalName = relativePath.split('/')[0];

    metadata.push({
      canonicalName,
      gcsPath: file.name,
      localPath
    });
  }

  fs.writeFileSync(
    path.join(OUTPUT_DIR, 'metadata.json'),
    JSON.stringify(metadata, null, 2)
  );

  console.log('Done.');
}

main().catch(console.error);