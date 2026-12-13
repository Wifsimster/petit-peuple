import type { SkillId } from './catalog';

/** Where each card's evidence can be checked. */
export const SOURCES: Record<SkillId, { label: string; url: string }> = {
  forage: {
    label: "Smithsonian – Outils et alimentation",
    url: "https://humanorigins.si.edu/human-characteristics/tools-food",
  },
  gather_wood: {
    label: "Université de Tübingen – Outils de bois de Marathousa",
    url: "https://uni-tuebingen.de/en/university/news-and-publications/press-releases/archive/archivfullview-press-releases/article/earliest-evidence-of-wooden-tools-used-by-humans/",
  },
  gather_stone: {
    label: "Stout et al. – Choix des roches à Gona",
    url: "https://experts.arizona.edu/en/publications/raw-material-selectivity-of-the-earliest-stone-toolmakers-at-gona/",
  },
  stone_tools: {
    label: "Semaw et al., Nature 1997 – Outils de Gona",
    url: "https://doi.org/10.1038/385333a0",
  },
  demonstration: {
    label: "Morgan et al., Nature Communications 2015",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC4338549",
  },
  protolanguage: {
    label: "J. Archaeol. Method Theory 2020 – Langage et Acheuléen",
    url: "https://link.springer.com/article/10.1007/s10816-020-09480-9",
  },
  fire: {
    label: "Berna et al., PNAS 2012 – Wonderwerk",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3356665",
  },
  cooking: {
    label: "Université hébraïque – Poissons cuits de Gesher Benot Ya’aqov",
    url: "https://cris.huji.ac.il/en/publications/evidence-for-the-cooking-of-fish-780000-years-ago-at-gesher-benot/",
  },
  shelter: {
    label: "Smithsonian – Abri de Terra Amata",
    url: "https://humanorigins.si.edu/evidence/behavior/terra-amata-shelter",
  },
  speech: {
    label: "D’Anastasio et al., PLoS ONE 2013 – Hyoïde de Kebara 2",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3867335",
  },
  fishing: {
    label: "Yellen et al., Science 1995 – Harpons de Katanda",
    url: "https://scilit.com/publications/d7ee18e4fa4981b5cbfddafab7066642",
  },
  symbols: {
    label: "Henshilwood et al., Science 2002 – Ocres gravées de Blombos",
    url: "https://research.aber.ac.uk/en/publications/emergence-of-modern-human-behavior-middle-stone-age-engravings-fr/",
  },
  storytelling: {
    label: "Wiessner, PNAS 2014 – Paroles au coin du feu",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC4191796",
  },
  ritual: {
    label: "Université hébraïque – Sépultures de Tinshemet",
    url: "https://www.eurekalert.org/news-releases/1076279",
  },
  art: {
    label: "Archaeology Magazine – Main au pochoir de Muna (2026)",
    url: "https://archaeology.org/news/2026/01/22/hand-stencil-in-indonesia-named-oldest-rock-art/",
  },
  sewing: {
    label: "Gilligan et al., Science Advances 2024 – Aiguilles à chas",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC11212769",
  },
  tally: {
    label: "Institut des Sciences naturelles (Bruxelles) – Ishango",
    url: "https://naturalsciences.be/file/cc73d96153bbd5448a56f19d925d05b1379c7f21/369895724a871d793f603e27d8e31fae74fdbf13/inst_202403_brochure_ishango_en_fv.pdf",
  },
  pottery: {
    label: "Wu et al., Science 2012 – Poterie de Xianrendong",
    url: "https://ui.adsabs.harvard.edu/abs/2012Sci...336.1696W/abstract",
  },
  apprenticeship: {
    label: "Ministère de la Culture – Étiolles, un long apprentissage",
    url: "https://archeologie.culture.gouv.fr/etiolles/en/long-apprenticeship",
  },
  megaliths: {
    label: "Institut archéologique allemand – Göbekli Tepe",
    url: "https://dainst.org/en/research/projects/noslug/5746",
  },
  storage: {
    label: "Kuijt et Finlayson, PNAS 2009 – Greniers de Dhra’",
    url: "https://doi.org/10.1073/pnas.0812764106",
  },
  farming: {
    label: "Larson et al., PNAS 2014 – Foyers de domestication",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC4035915",
  },
  chop: {
    label: "Ministère de la Culture – Abattre les arbres au Néolithique",
    url: "https://archeologie.culture.gouv.fr/palafittes/en/felling-trees",
  },
  husbandry: {
    label: "Zeder, PNAS 2008 – Domestication au Proche-Orient",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC2575338",
  },
  masonry: {
    label: "World History Encyclopedia – Jéricho ancienne",
    url: "https://www.worldhistory.org/article/951/early-jericho",
  },
  tokens: {
    label: "D. Schmandt-Besserat (Univ. du Texas) – Jetons et écriture",
    url: "https://sites.utexas.edu/dsb/tokens/tokens-and-writing-the-cognitive-development/",
  },
  temple: {
    label: "Wikipédia (anglais) – Eridu",
    url: "https://en.wikipedia.org/wiki/Eridu",
  },
  wheel: {
    label: "Bakker et al., Antiquity 1999 – Premiers véhicules à roues",
    url: "https://cambridge.org/core/journals/antiquity/article/earliest-evidence-of-wheeled-vehicles-in-europe-and-the-near-east/4835B594180234DC116F6F0105771573",
  },
  writing: {
    label: "Antiquity – Sceaux et signes, origines de l’écriture",
    url: "https://www.cambridge.org/core/journals/antiquity/article/seals-and-signs-tracing-the-origins-of-writing-in-ancient-southwest-asia/B3C2D400F3F80A7A0162D9035C9C2804",
  },
  phonetic: {
    label: "Metropolitan Museum – Les origines de l’écriture",
    url: "https://www.metmuseum.org/essays/the-origins-of-writing",
  },
  school: {
    label: "History of Information – Maison F de Nippur (E. Robson)",
    url: "https://historyofinformation.com/detail.php?id=1958",
  },
  alphabet: {
    label: "Université de Leyde – Inscriptions proto-sinaïtiques",
    url: "https://scholarlypublications.universiteitleiden.nl/access/item%3A3295774/view",
  },
};
