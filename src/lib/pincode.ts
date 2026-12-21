export type PostOfficeEntry = {
  Name?: string | null;
  BranchType?: string | null;
  DeliveryStatus?: string | null;
  Block?: string | null;
  District?: string | null;
  Division?: string | null;
  Region?: string | null;
  State?: string | null;
};

function cleanPlaceName(value?: string | null): string {
  if (!value) return "";
  const trimmed = value.trim();
  if (!trimmed || /^(na|n\/a|null|none)$/i.test(trimmed)) return "";
  return trimmed.replace(/\s*\([^)]*\)\s*$/g, "").trim();
}

function cleanPostOfficeName(value?: string | null): string {
  return cleanPlaceName(value)
    .replace(/\s+(H\.?O\.?|S\.?O\.?|B\.?O\.?|G\.?P\.?O\.?)$/i, "")
    .trim();
}

const DISTRICT_TO_CITY_EXACT: Record<string, string> = {
  "mumbai suburban": "Mumbai",
  "mumbai city": "Mumbai",
  "kanpur nagar": "Kanpur",
  "kanpur dehat": "Kanpur",
  "bengaluru urban": "Bengaluru",
  "bengaluru rural": "Bengaluru",
  "bangalore urban": "Bangalore",
  "bangalore rural": "Bangalore",
  "s.a.s. nagar": "Mohali",
  "sas nagar": "Mohali",
  "sahibzada ajit singh nagar": "Mohali",
};

function scorePostOffice(po: PostOfficeEntry, majorityDistrict: string): number {
  let score = 0;
  const branchType = (po.BranchType || "").toLowerCase();
  if (branchType.includes("head")) score += 5;
  else if (branchType.includes("sub")) score += 3;

  if ((po.DeliveryStatus || "").toLowerCase() === "delivery") score += 2;

  const d = cleanPlaceName(po.District).toLowerCase();
  if (majorityDistrict && d === majorityDistrict) score += 2;

  return score;
}

function getMajorityDistrict(postOffices: PostOfficeEntry[]): string {
  const districtCounts = new Map<string, number>();
  for (const po of postOffices) {
    const d = cleanPlaceName(po.District).toLowerCase();
    if (d) districtCounts.set(d, (districtCounts.get(d) ?? 0) + 1);
  }

  let majorityDistrict = "";
  let maxCount = 0;
  districtCounts.forEach((count, key) => {
    if (count > maxCount) {
      maxCount = count;
      majorityDistrict = key;
    }
  });
  return majorityDistrict;
}

function pickPrimaryPostOffice(postOffices: PostOfficeEntry[], majorityDistrict: string): PostOfficeEntry {
  let best = postOffices[0]!;
  let bestScore = -1;

  for (const po of postOffices) {
    const score = scorePostOffice(po, majorityDistrict);
    if (score > bestScore) {
      bestScore = score;
      best = po;
    }
  }

  return best;
}

/**
 * Resolve an accurate, customer-facing Indian city/district, state, and ordered locality list
 * from api.postalpincode.in PostOffice records.
 */
export function resolveCityAndStateFromPostOffices(postOffices: PostOfficeEntry[]): {
  city: string;
  state: string;
  area: string;
  areas: string[];
} {
  if (!postOffices || postOffices.length === 0) {
    return { city: "", state: "", area: "", areas: [] };
  }

  const majorityDistrict = getMajorityDistrict(postOffices);
  const primary = pickPrimaryPostOffice(postOffices, majorityDistrict);
  const state = cleanPlaceName(primary.State);
  const district = cleanPlaceName(primary.District);
  const block = cleanPlaceName(primary.Block);
  const division = cleanPlaceName(primary.Division);
  const region = cleanPlaceName(primary.Region);
  const area = cleanPostOfficeName(primary.Name);

  const rankedAreas = [...postOffices]
    .sort((a, b) => scorePostOffice(b, majorityDistrict) - scorePostOffice(a, majorityDistrict))
    .map((po) => cleanPostOfficeName(po.Name))
    .filter(Boolean);
  const areas = Array.from(new Set(rankedAreas));

  const headOffice = postOffices.find((po) =>
    (po.BranchType || "").toLowerCase().includes("head")
  );
  const headOfficeCity = headOffice ? cleanPostOfficeName(headOffice.Name) : "";

  const allText = postOffices
    .map((po) => `${po.Name || ""} ${po.Block || ""} ${po.Division || ""} ${po.Region || ""}`)
    .join(" ");

  let city = district;
  const districtLower = district.toLowerCase();

  // 1. Gautam Buddha Nagar -> Noida / Greater Noida
  if (districtLower === "gautam buddha nagar") {
    if (/greater\s+noida/i.test(allText)) {
      city = "Greater Noida";
    } else if (/\bnoida\b/i.test(allText) || /noida/i.test(headOfficeCity)) {
      city = "Noida";
    } else if (block) {
      city = block;
    }
  }
  // 3. Thane -> Navi Mumbai when division is New Mumbai / Navi Mumbai
  else if (districtLower === "thane") {
    if (/new\s+mumbai|navi\s+mumbai/i.test(`${division} ${block} ${allText}`)) {
      city = "Navi Mumbai";
    } else {
      city = "Thane";
    }
  }
  // 4. Hyderabad peripheral districts -> Hyderabad
  else if (
    ["k.v.rangareddy", "k.v. rangareddy", "rangareddy", "ranga reddy", "medchal-malkajgiri", "medchal malkajgiri"].includes(
      districtLower
    )
  ) {
    city = /hyderabad/i.test(`${region} ${division}`) ? "Hyderabad" : headOfficeCity || district;
  }
  // 5. Kamrup / Kamrup Metropolitan -> Guwahati when under Guwahati division/region
  else if (districtLower === "kamrup" || districtLower === "kamrup metropolitan") {
    city = /guwahati/i.test(`${division} ${region} ${headOfficeCity}`)
      ? "Guwahati"
      : headOfficeCity || district;
  }
  // 6. Ernakulam -> Kochi
  else if (districtLower === "ernakulam") {
    city = /kochi/i.test(`${region} ${block} ${headOfficeCity}`)
      ? "Kochi"
      : headOfficeCity || district;
  }
  // 7. Khorda / Khordha -> Bhubaneswar
  else if (districtLower === "khorda" || districtLower === "khordha") {
    city = /bhubaneswar/i.test(`${division} ${region} ${block} ${headOfficeCity}`)
      ? "Bhubaneswar"
      : headOfficeCity || district;
  }
  // 8. East Singhbhum -> Jamshedpur
  else if (districtLower === "east singhbhum") {
    city = headOfficeCity || "Jamshedpur";
  }
  // 9. Exact administrative district -> city table
  else if (DISTRICT_TO_CITY_EXACT[districtLower]) {
    city = DISTRICT_TO_CITY_EXACT[districtLower];
  }
  // 10. Generic fallback for Rural/Urban/Suburban/Dehat districts when a Head Post Office defines the city
  else if (
    headOfficeCity &&
    /\b(dehat|urban|rural|suburban|metropolitan)\b/i.test(district)
  ) {
    city = headOfficeCity;
  }

  return {
    city: city || block || region || area,
    state,
    area: area || areas[0] || "",
    areas,
  };
}
