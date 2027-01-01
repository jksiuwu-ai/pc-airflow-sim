# Airflow Optimizer

Open the simulator, set the hardware, room temperature and load, then use **Find best setup** under the canvas. Search runs in a dedicated Web Worker. Changing the build invalidates the search. Applying a result preserves the comparison until the next search or manual edit.

## Reading results

- Candidate layouts are deterministic samples. The search tries edits to the current layout and a set of zone orders, fan counts, speeds and direction changes. It keeps the cooler, components, load and ambient temperature fixed. Radiator relocation is opt-in.
- The fan cap includes active radiator fans. Existing inventory is matched by nominal slot size for non-radiator fans. Extra fans are counted by size. Cables, headers, and exact physical fit still need checking.
- Each goal nominates up to four layouts using the fast thermal model. The interactive search also considers the best average per fan count. The shortlist is recalculated with local CFD and re-ranked. A compatible original layout competes if it meets the filters. Identical winners are possible.
- CPU and GPU use uncapped temperature estimates for ranking. The average is the arithmetic mean of displayed CPU and GPU temperatures before rounding. Overall uses the existing advisor score with an additional penalty within 3°C of a chip's temperature limit or above.
- Quiet mode minimizes the sum of cubed normalized fan speeds under both temperature limits. This is a proxy without acoustic measurements. Value minimizes active fan count within 1°C of the best non-throttled mean. Dust minimizes the existing dust index. Quiet, value and dust exclude throttled candidates.
- Case guides use the gaming B configuration at 24°C with up to six fans at 70% or below. They shortlist two candidates per goal to limit build time. A guide is a starting point for the interactive search.

## Measurements

Record CPU package and GPU core averages after temperatures stabilize on the original configuration. Use the same load, room temperature and fan settings as the simulation. Open the measurement panel after searching. Keep the exported JSON to import again with that original build.

The import accepts a JSON file of at most 16 KiB with version 1, the exact original build hash without the leading #, and numeric cpuC and gpuC between ambient and 125°C. A mismatch is rejected. Each chip's measured minus estimated offset is added to its selected result for comparison. This assumes a constant error across layouts. It does not train the shared model or change rankings. Verify the new layout with a second measurement.

Readings stay in component memory unless exported or shared. The optional email link opens a draft with the configuration and readings for the site's contact address. The visitor chooses whether to send it. No measurement collection API is required.

## Checks

Run `npm run build` and `npm run verify`. Run `npx tsx scripts/optimizerCheck.ts` for CFD, inventory, share links, radiator and glass checks. With a local preview running, set `E2E_URL` to the preview home and `E2E_CHROME` to the Chrome executable, then run `node scripts/optimizerBrowser.mjs`. Set `AO_OUT` to an existing directory to capture screenshots and a comparison card.
