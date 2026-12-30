// Build an isolated QA entry from the actual production modules.
// esbuild scripts/qaCoreEntry.ts --bundle --platform=node --format=esm --define:import.meta.env.DEV=false --outfile=<local path>
export * from '../src/core';
export * from '../src/characters';
export * from '../src/ai/cpu';
export * from '../src/ai/types';
export * from '../src/render/FixedStep';
