#!/usr/bin/env node

import { main } from "./index.js";

main(process.argv.slice(2)).catch((error) => {
  console.error(error.message);
  if (error.stack) {
    console.error(error.stack);
  }
  process.exitCode = 1;
});
