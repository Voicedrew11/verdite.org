// Each mod format by its name in src/data/mod-games.ts. A new format is a new
// file here and an entry below.

import type { ModFormatName } from "../../../src/data/mod-games.ts";
import type { ModFormat } from "../download.ts";
import { holyland } from "./holyland.ts";
import { verdite1 } from "./verdite1.ts";
import { zeptar } from "./zeptar.ts";

export const formats: Record<ModFormatName, ModFormat> = { holyland, verdite1, zeptar };
