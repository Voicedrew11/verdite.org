// Each mod format by its name in src/data/mod-games.ts. A new format is a new
// file here and an entry below.

import type { ModFormatName } from "../../../src/data/mod-games.ts";
import type { ModFormat } from "../download.ts";
import { holyland } from "./holyland.ts";

export const formats: Record<ModFormatName, ModFormat> = { holyland };
