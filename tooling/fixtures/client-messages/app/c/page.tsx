import { Shared } from "../../parts/shared";
import { Computed } from "../../parts/computed";
import { useTranslations as barrelled } from "../../parts/intl-barrel";
import { useLeaves as fromBarrel } from "../../parts/leaves-barrel";
import { LeavesWhole } from "../../parts/leaves-whole";
import { LeavesKept } from "../../parts/leaves-kept";
import { Old } from "../../parts/old";
import { Legacy } from "../../parts/legacy";

export default function CPage() {
  return [Shared, Computed, barrelled, fromBarrel, LeavesWhole, LeavesKept, Old, Legacy];
}
