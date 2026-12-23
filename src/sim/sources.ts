import type { SkillId } from './catalog';
import type { ToolId } from './tools';
import type { WorkshopKind } from './types';

export interface Source {
  label: string;
  url: string;
}

/** Where each card's evidence can be checked. */
export const SOURCES: Record<SkillId, Source> = {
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

/** The same for the places of the village (see `workshops.ts`). */
export const PLACE_SOURCES: Record<WorkshopKind, Source> = {
  knap: { label: 'Sci.News, boucherie de Boxgrove (UCL)', url: 'https://www.sci.news/archaeology/homo-heidelbergensis-horse-butchery-site-08812.html' },
  rack: { label: 'CNRS Éditions, L’alimentation à découvert', url: 'https://books.openedition.org/editionscnrs/10304' },
  woodshed: { label: 'archaeologymag.com, abri Romaní', url: 'https://archaeologymag.com/2026/10/neanderthal-woodworking-was-more-advanced/' },
  ancestors: { label: 'Natural History Museum, Londres', url: 'https://www.nhm.ac.uk/discover/news/2018/march/ancient-human-dna-recovered-from-the-oldest-cemetery-in-africa.html' },
  lookout: { label: 'Wikipédia, Tell es-Sultan', url: 'https://fr.wikipedia.org/wiki/Tell_es-Sultan' },
  tannery: { label: 'Hallett et al., iScience, 2021', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC8478944' },
  healer: { label: 'Université de York, El Sidrón', url: 'https://www.york.ac.uk/news-and-events/features/el-sidron/' },
  smokehouse: { label: 'Musée Reimeikan, préfecture de Kagoshima', url: 'https://www.pref.kagoshima.jp/ab23/reimeikan/josetsu/theme/genshi/jomon/kgs01_s2_1.html' },
  playground: { label: 'Wikipedia (en), Cucuteni–Trypillia culture', url: 'https://en.wikipedia.org/wiki/Cucuteni%E2%80%93Trypillia_culture' },
  dancefloor: { label: 'Wikipedia (en), Nevalı Çori', url: 'https://en.wikipedia.org/wiki/Neval%C4%B1_%C3%87ori' },
  oven: { label: 'CORDIS, Commission européenne', url: 'https://cordis.europa.eu/article/id/123781-trending-science-we-loved-our-bread-all-the-way-back-to-the-stone-age/fr' },
  potter: { label: 'Revue Paléorient, typologie des fours', url: 'https://journals.openedition.org/paleorient/3799' },
  boatyard: { label: 'Wikipedia (en), Pesse canoe', url: 'https://en.wikipedia.org/wiki/Pesse_canoe' },
  pen: { label: 'Stiner et al., PNAS, 2014', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4060719' },
  mill: { label: 'P. Matthiae, Ebla (table des planches)', url: 'https://urn.ub.unibe.ch/urn:ch:slsp:9781138850651:ihv:pdf' },
  commons: { label: 'S. Mithen, Humanities and Social Sciences Communications, 2020', url: 'https://www.nature.com/articles/s41599-020-00615-7' },
  orchard: { label: 'Harvard Gazette, figues de Gilgal', url: 'https://news.harvard.edu/gazette/story/2006/06/figs-likely-first-domesticated-crop' },
  well: { label: 'Archaeology Data Service, Kissonerga-Mylouthkia', url: 'https://archaeologydataservice.ac.uk/archives/view/mylouthkia_ba_2009/overview.cfm' },
  saltworks: { label: 'Antiquity, Weller et Dumitroaia (2005)', url: 'https://www.antiquity.ac.uk/projgall/weller306/' },
  weaver: { label: 'Phys.org, d’après la revue Antiquity (2021)', url: 'https://phys.org/news/2021-11-unearthed-textiles-stone-age-settlement.html' },
  brickyard: { label: 'Wikipédia, Tell es-Sultan', url: 'https://fr.wikipedia.org/wiki/Tell_es-Sultan' },
  brewery: { label: 'Expédition de Hiérakonpolis, brasseries HK11C', url: 'https://hierakonpolis-online.org/index.php/explore-the-predynastic-settlement/breweries/hk11-wadi-breweries' },
  apiary: { label: 'Wikipédia, Apiculture', url: 'https://fr.wikipedia.org/wiki/Apiculture' },
  suncircle: { label: 'eMuseum Himmelswege, le site de Goseck', url: 'https://www.emuseum-himmelswege.de/en/dig-deeper/the-goseck-site/features' },
  washhouse: { label: 'Wikipédia, Lavoir', url: 'https://fr.wikipedia.org/wiki/Lavoir_(bassin_public)' },
  press: { label: 'National Geographic, Areni-1 (2011)', url: 'https://www.nationalgeographic.com/culture/article/110111-oldest-wine-press-making-winery-armenia-science-ucla' },
  stable: { label: 'Antiquity, Gaastra, Greenfield et Vander Linden (2018)', url: 'https://www.cambridge.org/core/journals/antiquity/article/gaining-traction-on-cattle-exploitation-zooarchaeological-evidence-from-the-neolithic-western-balkans/4D7976886FE66AF19A956ADA45FAA376' },
  cartwright: { label: 'Wikipédia, Roue des marais de Ljubljana', url: 'https://fr.wikipedia.org/wiki/Roue_des_marais_de_Ljubljana' },
  foundry: { label: 'UCL, The Rise of Metallurgy in Eurasia, chap. 11', url: 'https://discovery.ucl.ac.uk/id/eprint/10134145/7/Radivojevic_Ch11_The%20Rise%20of%20Metallurgy%20in%20Eurasia.pdf' },
  archive: { label: 'Wikipédia, Tablettes d’Ebla', url: 'https://fr.wikipedia.org/wiki/Tablettes_d%27Ebla' },
  schoolhouse: { label: 'UCL, Eleanor Robson, « House F » à Nippur (2015)', url: 'https://discovery.ucl.ac.uk/id/eprint/1476493/2/Robson_c05-2015-07-27.pdf' },
  guesthouse: { label: 'ETCSL (Oxford), hymne Shulgi A', url: 'https://etcsl.orinst.ox.ac.uk/section2/tr24201.htm' },
  baths: { label: 'Wikipedia (en), Great Bath', url: 'https://en.wikipedia.org/wiki/Great_Bath' },
};

/** And for what they hold in their hands (see `tools.ts`). */
export const TOOL_SOURCES: Record<ToolId, Source> = {
  basket: { label: 'Discover Magazine, « The Basket Age »', url: 'https://www.discovermagazine.com/the-basket-age-14273' },
  digger: { label: 'PNAS, 2018 (Aranguren et al.)', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5834685/' },
  rope: { label: 'Hominides, « Néandertal tressait des cordes ? »', url: 'https://www.hominides.com/neandertal-tressait-des-cordes/' },
  scraper: { label: 'Revue PALEO, 2014 (grattoirs de Canaule II, Dordogne)', url: 'https://journals.openedition.org/paleo/2707' },
  axe: { label: 'Wikipédia, Polissoir (archéologie)', url: 'https://fr.wikipedia.org/wiki/Polissoir_(arch%C3%A9ologie)' },
  pick: { label: 'English Heritage, Grime’s Graves', url: 'https://www.english-heritage.org.uk/visit/places/grimes-graves-prehistoric-flint-mine/history/collection/' },
  wedge: { label: 'Université de York, Star Carr', url: 'https://www.york.ac.uk/news-and-events/news/2010/research/earliest-house/' },
  sledge: { label: 'Antiquity, 2019 (Pitulko et al.)', url: 'https://www.cambridge.org/core/journals/antiquity/article/they-came-from-the-ends-of-the-earth-longdistance-exchange-of-obsidian-in-the-high-arctic-during-the-early-holocene/2E794FBDD92506F51E340055A86F4FC9' },
  lamp: { label: 'Revue PALEO, 2019 (« Speed dating » à Lascaux)', url: 'https://journals.openedition.org/paleo/4558' },
  pestle: { label: 'Wikipédia, Natoufien', url: 'https://fr.wikipedia.org/wiki/Natoufien' },
  needle: { label: 'Hominides, « Les aiguilles à chas »', url: 'https://www.hominides.com/les-aiguilles-a-chas-une-revolution-dans-nos-comportements/' },
  packframe: { label: 'Musée archéologique du Haut-Adige, Ötzi', url: 'https://www.iceman.it/en/equipment/' },
  adze: { label: 'PLOS ONE, 2012 (Tegel et al.)', url: 'https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0051374' },
  drill: { label: 'Wikipédia, Mehrgarh', url: 'https://fr.wikipedia.org/wiki/Mehrgarh' },
  hooks: { label: 'Archaeology Magazine, 2016', url: 'https://archaeology.org/news/2016/09/19/160919-okinawa-fish-hooks/' },
  net: { label: 'Wikipédia (en anglais), Antrea Net', url: 'https://en.wikipedia.org/wiki/Antrea_Net' },
  trap: { label: 'Antiquity, 2007 (McQuade et O’Donnell)', url: 'https://www.cambridge.org/core/journals/antiquity/article/abs/late-mesolithic-fish-traps-from-the-liffey-estuary-dublin-ireland/C594C78B89D21BE737883E5305EB4DFE' },
  paddle: { label: 'Star Carr, volume 2 (White Rose University Press, 2018)', url: 'https://doi.org/10.22599/book2' },
  drum: { label: 'Beijing Daily, entretien avec le responsable des fouilles de Gangshang (en chinois)', url: 'https://xinwen.bjd.com.cn/content/s62454c5de4b039dcd7c21db8.html' },
  hoe: { label: 'ETCSL, université d’Oxford : The debate between the Hoe and the Plough', url: 'https://etcsl.orinst.ox.ac.uk/section5/tr531.htm' },
  sickle: { label: 'PLOS ONE, 2016 : Composite Sickles and Cereal Harvesting Methods at Ohalo II', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5120854/' },
  winnow: { label: 'British Museum, copie de la peinture par Nina M. Davies (Google Arts & Culture)', url: 'https://artsandculture.google.com/asset/harvest-scenes-replica-of-a-wall-painting-from-the-tomb-of-menna-nina-m-davies/XwEjjXwwqoyJZg' },
  pot: { label: 'Université de Boston, d’après Science (2012)', url: 'https://www.bu.edu/articles/2012/a-prehistoric-pottery-barn/' },
  yoke: { label: 'Jules Janick, université Purdue : Ancient Egyptian Agriculture and the Origins of Horticulture', url: 'https://hort.purdue.edu/newcrop/Hort_306/text/lec06.pdf' },
  spindle: { label: 'Futura, d’après PLOS ONE (2024)', url: 'https://www.futura-sciences.com/sciences/actualites/histoire-ces-objets-prehistoriques-remettent-question-tout-ce-on-sait-roue-118162/' },
  shaduf: { label: 'Revue Water (2015) : histoire des machines à élever l’eau', url: 'https://www.mdpi.com/2073-4441/7/9/5031' },
  mold: { label: 'Flinders Petrie, Tools and Weapons (1917), p. 42', url: 'https://archive.org/details/toolsweaponsillu00petr/page/42/mode/1up' },
  plumb: { label: 'Flinders Petrie, Tools and Weapons (1917), p. 42', url: 'https://archive.org/details/toolsweaponsillu00petr/page/42/mode/1up' },
  gnomon: { label: 'He Nu, Social Evolution & History (2018)', url: 'https://www.sociostudies.org/upload/sociostudies.org/journal/seh/2018_2/205-234.pdf' },
  potwheel: { label: 'Valentine Roux, CNRS (HAL)', url: 'https://shs.hal.science/halshs-01569274v1' },
  scale: { label: 'PNAS, 2021 : Bronze Age weight systems', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC8271817/' },
  bellows: { label: 'Biblical Archaeology Society, peinture de la tombe de Rekhmirê', url: 'https://library.biblicalarchaeology.org/images/bsba080604800ljpg/' },
  bronze: { label: 'Penn Museum, revue Expedition : Early Tin in the Near East', url: 'https://www.penn.museum/sites/expedition/early-tin-in-the-near-east/' },
  stylus: { label: 'Wikipédia, Débuts de l’écriture en Mésopotamie', url: 'https://fr.wikipedia.org/wiki/D%C3%A9buts_de_l%27%C3%A9criture_en_M%C3%A9sopotamie' },
};
