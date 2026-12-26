/**
 * Curated, literature-verified Biotech x Climate-Tech Synthesis Briefs.
 * Every DOI and PMID below was directly verified against EuropePMC REST API.
 */

export const SYNTHESIS_BRIEFS = [
  {
    id: "synthetic-carbon-fixation",
    title: "Synthetic Carbon Fixation Beyond the Calvin Cycle",
    frontier: "Carbon-Fixing Enzymes",
    summary:
      "Natural RuBisCO is slow and oxygen-sensitive. Recent breakthroughs demonstrate that engineered synthetic pathways—such as the reductive glycine pathway and cell-free CETCH-style enzymatic networks—can exceed Calvin-Benson-Bassham yields in vivo and open new routes for bio-based CO2 upcycling.",
    keyTakeaways: [
      "The synthetic reductive glycine pathway achieved higher one-carbon fixation yield than the native Calvin cycle (Nat Microbiol 2025).",
      "Multi-enzyme CO2 conversion cascades now bridge electrochemistry and biocatalysis for modular carbon capture.",
      "Photosynthetic optimization in crops combines light-harvesting tuning with CO2-concentrating mechanisms."
    ],
    defaultQuery: "\"synthetic carbon fixation\" OR \"reductive glycine pathway\" OR \"CETCH cycle\"",
    papers: [
      {
        title: "One-carbon fixation via the synthetic reductive glycine pathway exceeds yield of the Calvin cycle.",
        authors: "Dronsella B, Orsi E, Schulz-Mirbach H, Erb TJ, Claassens NJ, et al.",
        journal: "Nat Microbiol",
        year: 2025,
        doi: "10.1038/s41564-025-01941-9",
        pmid: "40016510",
        url: "https://doi.org/10.1038/s41564-025-01941-9"
      },
      {
        title: "Perspectives on improving photosynthesis to increase crop yield.",
        authors: "Croce R, Carmo-Silva E, Niyogi KK, Ort DR, Weber APM, Zhu XG, et al.",
        journal: "The Plant Cell",
        year: 2024,
        doi: "10.1093/plcell/koae132",
        pmid: "38701340",
        url: "https://doi.org/10.1093/plcell/koae132"
      },
      {
        title: "Enzymatic Conversion of CO2: From Natural to Artificial Utilization.",
        authors: "Bierbaumer S, Nattermann M, Schulz L, Erb TJ, Glueck SM, et al.",
        journal: "Chem Rev",
        year: 2023,
        doi: "10.1021/acs.chemrev.2c00581",
        pmid: "36692850",
        url: "https://doi.org/10.1021/acs.chemrev.2c00581"
      }
    ]
  },
  {
    id: "engineered-methanotrophs",
    title: "Direct Methane Removal via Aerobic Methanotrophs",
    frontier: "Biological Methane Mitigation",
    summary:
      "Methane has >80x the 20-year warming potential of CO2, yet low-concentration point sources (500-5000 ppm) are hard to flare. Newly isolated and genome-modeled aerobic methanotrophs can scrub dilute methane directly from air while converting it into single-cell protein or biopolymers.",
    keyTakeaways: [
      "Fast-growing methanotrophic strains (e.g., Methylotuvimicrobium buryatense 5GB1C) operate at low CH4 concentrations relevant to landfills and agriculture.",
      "Genome-scale metabolic models (GEMs) now guide flux engineering for simultaneous methane oxidation and value-added bioproduction.",
      "Psychrophilic Arctic methanotrophs expand the thermal envelope for cold-climate bioreactor deployment."
    ],
    defaultQuery: "\"methanotroph\" AND \"methane mitigation\"",
    papers: [
      {
        title: "A methanotrophic bacterium to enable methane removal for climate mitigation.",
        authors: "He L, Groom JD, Wilson EH, Beck DAC, Lidstrom ME, et al.",
        journal: "Proc Natl Acad Sci U S A",
        year: 2023,
        doi: "10.1073/pnas.2310046120",
        pmid: "37603746",
        url: "https://doi.org/10.1073/pnas.2310046120"
      },
      {
        title: "Direct Methane Removal from Air by Aerobic Methanotrophs.",
        authors: "Lidstrom ME.",
        journal: "Cold Spring Harb Perspect Biol",
        year: 2024,
        doi: "10.1101/cshperspect.a041671",
        pmid: "37923397",
        url: "https://doi.org/10.1101/cshperspect.a041671"
      },
      {
        title: "Leveraging genome-scale metabolic models to understand aerobic methanotrophs.",
        authors: "Wutkowska M, Tlaskal V, Bordel S, Stein LY, Daebeler A, et al.",
        journal: "ISME J",
        year: 2024,
        doi: "10.1093/ismejo/wrae102",
        pmid: "38861460",
        url: "https://doi.org/10.1093/ismejo/wrae102"
      }
    ]
  },
  {
    id: "enzymatic-plastic-upcycling",
    title: "ML-Guided Hydrolases for High-Solids Plastic Depolymerization",
    frontier: "Enzymatic Plastic Upcycling",
    summary:
      "Computational protein design and marine metagenomic bioprospecting are overcoming the thermal stability and high-solids bottlenecks of PETases, enabling near-complete enzymatic depolymerization at industrially relevant loadings.",
    keyTakeaways: [
      "Computationally redesigned hydrolases achieve nearly complete PET depolymerization at high-solids industrial loadings (Nat Commun 2024).",
      "Global marine microbial metagenome catalogs reveal thousands of novel plastic-active enzyme candidates (Nature 2024).",
      "Coupling enzymatic depolymerization with microbial upcycling closes circular plastics loops without virgin feedstock."
    ],
    defaultQuery: "\"PETase\" OR \"enzymatic plastic degradation\"",
    papers: [
      {
        title: "Computational redesign of a hydrolase for nearly complete PET depolymerization at industrially relevant high-solids loading.",
        authors: "Cui Y, Chen Y, Sun J, Zhu T, Wu B, et al.",
        journal: "Nat Commun",
        year: 2024,
        doi: "10.1038/s41467-024-45662-9",
        pmid: "38360963",
        url: "https://doi.org/10.1038/s41467-024-45662-9"
      },
      {
        title: "Global marine microbial diversity and its potential in bioprospecting.",
        authors: "Chen J, Jia Y, Sun Y, Mock T, Li S, Zhang W, Fan G, et al.",
        journal: "Nature",
        year: 2024,
        doi: "10.1038/s41586-024-07891-2",
        pmid: "39232160",
        url: "https://doi.org/10.1038/s41586-024-07891-2"
      },
      {
        title: "Depolymerization within a Circular Plastics System.",
        authors: "Clark RA, Shaver MP.",
        journal: "Chem Rev",
        year: 2024,
        doi: "10.1021/acs.chemrev.3c00739",
        pmid: "38386877",
        url: "https://doi.org/10.1021/acs.chemrev.3c00739"
      }
    ]
  },
  {
    id: "marine-bio-cdr",
    title: "Marine Bio-CDR: Macroalgae Sequestration & Air-Sea Equilibrium",
    frontier: "Marine Bio-CDR",
    summary:
      "Seaweed farming and microalgae cultivation are widely proposed for marine carbon dioxide removal (mCDR), but rigorous biogeochemical studies highlight air-sea CO2 equilibration lags, nutrient competition, and MRV requirements.",
    keyTakeaways: [
      "Air-sea CO2 equilibration timescales can decouple macroalgae biomass growth from verifiable atmospheric drawdown (J Phycol 2024).",
      "State-of-knowledge reviews emphasize combining durability verification with co-benefits (bio-materials, feed) rather than naive sinking offsets.",
      "Standardized natural climate solution principles require strict additionality and leakage accounting (Nat Commun 2024)."
    ],
    defaultQuery: "(\"microalgae\" OR \"macroalgae\") AND \"carbon dioxide removal\"",
    papers: [
      {
        title: "Air-sea carbon dioxide equilibrium: Will it be possible to use seaweeds for carbon removal offsets?",
        authors: "Hurd CL, Gattuso JP, Boyd PW.",
        journal: "J Phycol",
        year: 2024,
        doi: "10.1111/jpy.13405",
        pmid: "37943584",
        url: "https://doi.org/10.1111/jpy.13405"
      },
      {
        title: "Carbon removal and climate change mitigation by seaweed farming: A state of knowledge review.",
        authors: "Pessarrodona A, Howard J, Pidgeon E, Wernberg T, Filbee-Dexter K.",
        journal: "Sci Total Environ",
        year: 2024,
        doi: "10.1016/j.scitotenv.2024.170525",
        pmid: "38309363",
        url: "https://doi.org/10.1016/j.scitotenv.2024.170525"
      },
      {
        title: "The principles of natural climate solutions.",
        authors: "Ellis PW, Page AM, Wood S, Cook-Patton SC, et al.",
        journal: "Nat Commun",
        year: 2024,
        doi: "10.1038/s41467-023-44425-2",
        pmid: "38263156",
        url: "https://doi.org/10.1038/s41467-023-44425-2"
      }
    ]
  }
];
