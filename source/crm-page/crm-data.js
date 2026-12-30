// ================================================================================================ CRM lists
// Countries with their dialing codes, cities by country, and industries. Used by the pickers in the CRM forms.

const prodiCrmCountries = "Afghanistan,AF,93;Albania,AL,355;Algeria,DZ,213;Andorra,AD,376;Angola,AO,244;Argentina,AR,54;Armenia,AM,374;Australia,AU,61;Austria,AT,43;Azerbaijan,AZ,994;Bahamas,BS,1242;Bahrain,BH,973;Bangladesh,BD,880;Barbados,BB,1246;Belarus,BY,375;Belgium,BE,32;Belize,BZ,501;Benin,BJ,229;Bhutan,BT,975;Bolivia,BO,591;Bosnia and Herzegovina,BA,387;Botswana,BW,267;Brazil,BR,55;Brunei,BN,673;Bulgaria,BG,359;Burkina Faso,BF,226;Burundi,BI,257;Cambodia,KH,855;Cameroon,CM,237;Canada,CA,1;Cape Verde,CV,238;Chad,TD,235;Chile,CL,56;China,CN,86;Colombia,CO,57;Comoros,KM,269;Congo,CG,242;Costa Rica,CR,506;Croatia,HR,385;Cuba,CU,53;Cyprus,CY,357;Czechia,CZ,420;Denmark,DK,45;Djibouti,DJ,253;Dominican Republic,DO,1809;DR Congo,CD,243;Ecuador,EC,593;Egypt,EG,20;El Salvador,SV,503;Equatorial Guinea,GQ,240;Eritrea,ER,291;Estonia,EE,372;Eswatini,SZ,268;Ethiopia,ET,251;Fiji,FJ,679;Finland,FI,358;France,FR,33;Gabon,GA,241;Gambia,GM,220;Georgia,GE,995;Germany,DE,49;Ghana,GH,233;Greece,GR,30;Guatemala,GT,502;Guinea,GN,224;Guyana,GY,592;Haiti,HT,509;Honduras,HN,504;Hong Kong,HK,852;Hungary,HU,36;Iceland,IS,354;India,IN,91;Indonesia,ID,62;Iran,IR,98;Iraq,IQ,964;Ireland,IE,353;Italy,IT,39;Ivory Coast,CI,225;Jamaica,JM,1876;Japan,JP,81;Jordan,JO,962;Kazakhstan,KZ,7;Kenya,KE,254;Kuwait,KW,965;Kyrgyzstan,KG,996;Laos,LA,856;Latvia,LV,371;Lebanon,LB,961;Lesotho,LS,266;Liberia,LR,231;Libya,LY,218;Liechtenstein,LI,423;Lithuania,LT,370;Luxembourg,LU,352;Macau,MO,853;Madagascar,MG,261;Malawi,MW,265;Malaysia,MY,60;Maldives,MV,960;Mali,ML,223;Malta,MT,356;Mauritania,MR,222;Mauritius,MU,230;Mexico,MX,52;Moldova,MD,373;Monaco,MC,377;Mongolia,MN,976;Montenegro,ME,382;Morocco,MA,212;Mozambique,MZ,258;Myanmar,MM,95;Namibia,NA,264;Nepal,NP,977;Netherlands,NL,31;New Zealand,NZ,64;Nicaragua,NI,505;Niger,NE,227;Nigeria,NG,234;North Macedonia,MK,389;Norway,NO,47;Oman,OM,968;Pakistan,PK,92;Palestine,PS,970;Panama,PA,507;Papua New Guinea,PG,675;Paraguay,PY,595;Peru,PE,51;Philippines,PH,63;Poland,PL,48;Portugal,PT,351;Puerto Rico,PR,1787;Qatar,QA,974;Romania,RO,40;Russia,RU,7;Rwanda,RW,250;Saudi Arabia,SA,966;Senegal,SN,221;Serbia,RS,381;Seychelles,SC,248;Sierra Leone,SL,232;Singapore,SG,65;Slovakia,SK,421;Slovenia,SI,386;Somalia,SO,252;South Africa,ZA,27;South Korea,KR,82;South Sudan,SS,211;Spain,ES,34;Sri Lanka,LK,94;Sudan,SD,249;Suriname,SR,597;Sweden,SE,46;Switzerland,CH,41;Syria,SY,963;Taiwan,TW,886;Tajikistan,TJ,992;Tanzania,TZ,255;Thailand,TH,66;Togo,TG,228;Trinidad and Tobago,TT,1868;Tunisia,TN,216;Turkey,TR,90;Turkmenistan,TM,993;Uganda,UG,256;Ukraine,UA,380;United Arab Emirates,AE,971;United Kingdom,GB,44;United States,US,1;Uruguay,UY,598;Uzbekistan,UZ,998;Venezuela,VE,58;Vietnam,VN,84;Yemen,YE,967;Zambia,ZM,260;Zimbabwe,ZW,263".split(";").map((row) => { const [name, code, dial] = row.split(","); return { name, code, dial }; });

const prodiCrmCityText = {
  AE: "Dubai,Abu Dhabi,Sharjah,Ajman,Ras Al Khaimah,Fujairah,Al Ain,Umm Al Quwain",
  SA: "Riyadh,Jeddah,Mecca,Medina,Dammam,Khobar,Dhahran,Tabuk,Abha,Taif,NEOM",
  KW: "Kuwait City,Hawalli,Salmiya,Farwaniya,Jahra,Ahmadi,Fahaheel,Sabah Al Salem",
  QA: "Doha,Al Rayyan,Al Wakrah,Lusail,Al Khor",
  BH: "Manama,Riffa,Muharraq,Isa Town,Sitra",
  OM: "Muscat,Salalah,Sohar,Nizwa,Sur",
  JO: "Amman,Zarqa,Irbid,Aqaba,Salt",
  LB: "Beirut,Tripoli,Sidon,Tyre,Jounieh",
  IQ: "Baghdad,Basra,Mosul,Erbil,Sulaymaniyah,Najaf,Karbala,Kirkuk",
  SY: "Damascus,Aleppo,Homs,Latakia",
  PS: "Ramallah,Gaza,Hebron,Nablus,Bethlehem",
  EG: "Cairo,Alexandria,Giza,Sharm El Sheikh,Hurghada,Luxor,Mansoura,Port Said",
  MA: "Casablanca,Rabat,Marrakesh,Fez,Tangier,Agadir",
  DZ: "Algiers,Oran,Constantine,Annaba",
  TN: "Tunis,Sfax,Sousse,Hammamet",
  LY: "Tripoli,Benghazi,Misrata",
  SD: "Khartoum,Omdurman,Port Sudan",
  YE: "Sanaa,Aden,Taiz,Mukalla",
  TR: "Istanbul,Ankara,Izmir,Bursa,Antalya,Adana,Gaziantep,Konya,Bodrum",
  IR: "Tehran,Isfahan,Shiraz,Mashhad,Tabriz",
  IN: "Mumbai,Delhi,Bengaluru,Hyderabad,Chennai,Kolkata,Pune,Ahmedabad,Jaipur,Kochi,Gurugram,Noida",
  PK: "Karachi,Lahore,Islamabad,Rawalpindi,Faisalabad,Peshawar",
  BD: "Dhaka,Chittagong,Khulna,Sylhet",
  LK: "Colombo,Kandy,Galle",
  NP: "Kathmandu,Pokhara",
  ID: "Jakarta,Surabaya,Bandung,Bali,Medan",
  MY: "Kuala Lumpur,George Town,Johor Bahru,Putrajaya",
  SG: "Singapore",
  TH: "Bangkok,Chiang Mai,Phuket,Pattaya",
  VN: "Ho Chi Minh City,Hanoi,Da Nang",
  PH: "Manila,Cebu,Davao,Quezon City",
  CN: "Shanghai,Beijing,Shenzhen,Guangzhou,Hangzhou,Chengdu,Wuhan",
  HK: "Hong Kong",
  TW: "Taipei,Taichung,Kaohsiung",
  JP: "Tokyo,Osaka,Kyoto,Yokohama,Nagoya,Sapporo,Fukuoka",
  KR: "Seoul,Busan,Incheon,Daegu",
  AU: "Sydney,Melbourne,Brisbane,Perth,Adelaide,Canberra",
  NZ: "Auckland,Wellington,Christchurch",
  GB: "London,Manchester,Birmingham,Edinburgh,Glasgow,Leeds,Bristol,Liverpool,Cambridge,Oxford",
  IE: "Dublin,Cork,Galway",
  FR: "Paris,Lyon,Marseille,Toulouse,Nice,Bordeaux,Lille",
  DE: "Berlin,Munich,Hamburg,Frankfurt,Cologne,Stuttgart,Düsseldorf",
  NL: "Amsterdam,Rotterdam,The Hague,Utrecht,Eindhoven",
  BE: "Brussels,Antwerp,Ghent",
  CH: "Zurich,Geneva,Basel,Bern,Lausanne",
  AT: "Vienna,Salzburg,Graz",
  IT: "Rome,Milan,Naples,Turin,Florence,Bologna,Venice",
  ES: "Madrid,Barcelona,Valencia,Seville,Malaga,Bilbao",
  PT: "Lisbon,Porto,Faro",
  GR: "Athens,Thessaloniki",
  SE: "Stockholm,Gothenburg,Malmö",
  NO: "Oslo,Bergen",
  DK: "Copenhagen,Aarhus",
  FI: "Helsinki,Tampere",
  PL: "Warsaw,Krakow,Wroclaw,Gdansk",
  CZ: "Prague,Brno",
  HU: "Budapest",
  RO: "Bucharest,Cluj-Napoca",
  BG: "Sofia,Plovdiv",
  UA: "Kyiv,Lviv,Odesa,Kharkiv",
  RU: "Moscow,Saint Petersburg,Kazan,Novosibirsk",
  KZ: "Almaty,Astana",
  GE: "Tbilisi,Batumi",
  AM: "Yerevan",
  AZ: "Baku",
  CY: "Nicosia,Limassol,Larnaca",
  US: "New York,Los Angeles,San Francisco,Chicago,Houston,Seattle,Austin,Boston,Miami,Washington,Atlanta,Dallas,Denver,San Diego,San Jose,Las Vegas,Phoenix,Philadelphia",
  CA: "Toronto,Vancouver,Montreal,Calgary,Ottawa,Edmonton",
  MX: "Mexico City,Guadalajara,Monterrey,Cancun",
  BR: "São Paulo,Rio de Janeiro,Brasília,Belo Horizonte,Curitiba",
  AR: "Buenos Aires,Córdoba,Rosario",
  CL: "Santiago,Valparaíso",
  CO: "Bogotá,Medellín,Cali",
  PE: "Lima,Cusco",
  ZA: "Johannesburg,Cape Town,Durban,Pretoria",
  NG: "Lagos,Abuja,Port Harcourt,Kano",
  KE: "Nairobi,Mombasa",
  GH: "Accra,Kumasi",
  ET: "Addis Ababa",
  TZ: "Dar es Salaam,Dodoma,Zanzibar",
  UG: "Kampala",
  RW: "Kigali",
  SN: "Dakar",
};
function prodiCrmCitiesOf(countryName) {
  const entry = prodiCrmCountries.find((item) => item.name.toLowerCase() === String(countryName || "").trim().toLowerCase());
  if (entry && prodiCrmCityText[entry.code]) return prodiCrmCityText[entry.code].split(",");
  return Object.values(prodiCrmCityText).flatMap((text) => text.split(",")).sort((a, b) => a.localeCompare(b));
}

const prodiCrmIndustries = "Accounting,Advertising and marketing,Aerospace and defense,Agriculture,Airlines and aviation,Apparel and fashion,Architecture and planning,Arts and culture,Automotive,Banking,Biotechnology,Broadcast media,Building materials,Business consulting,Chemicals,Civil engineering,Computer games,Computer hardware,Computer networking,Computer software,Construction,Consumer electronics,Consumer goods,Cosmetics,Dairy,Design,E-commerce,E-learning,Education,Electrical equipment,Energy and utilities,Engineering,Entertainment,Environmental services,Events,Executive search,Facilities services,Farming,Film and video,Financial services,Fine art,Fishery,Food and beverage,Food production,Fundraising,Furniture,Gambling and casinos,Government,Graphic design,Health and wellness,Higher education,Hospitality,Hospitals and healthcare,Human resources,Import and export,Industrial automation,Information technology,Insurance,International trade,Internet,Investment banking,Investment management,Law practice,Legal services,Libraries,Logistics and supply chain,Luxury goods,Machinery,Management consulting,Maritime,Market research,Mechanical engineering,Media production,Medical devices,Mental health care,Military,Mining and metals,Mobile apps,Museums,Music,Nonprofit,Oil and gas,Online media,Outsourcing,Packaging,Paper and forest products,Performing arts,Pharmaceuticals,Philanthropy,Photography,Plastics,Political organization,Primary education,Printing,Professional training,Public relations,Public safety,Publishing,Railroad,Real estate,Recreation,Recruiting,Renewable energy,Research,Restaurants,Retail,Sales and marketing,Security,Semiconductors,Shipbuilding,Sports,Staffing,Supermarkets,Telecommunications,Textiles,Think tanks,Tobacco,Translation,Transportation,Travel and tourism,Utilities,Venture capital,Veterinary,Warehousing,Wholesale,Wine and spirits,Wireless,Writing and editing,Other".split(",");

// Splits "+971 50 123 4567" into { dial: "971", number: "50 123 4567" } using the longest matching code.
function prodiCrmPhoneParts(value) {
  const text = String(value || "").trim();
  const digits = text.replace(/^\+/, "");
  if (!text.startsWith("+")) return { dial: "", number: text };
  const compact = digits.replace(/[^0-9]/g, "");
  const best = prodiCrmCountries.filter((item) => compact.startsWith(item.dial)).sort((a, b) => b.dial.length - a.dial.length)[0];
  if (!best) return { dial: "", number: text };
  const rest = digits.replace(/^\s*/, "").replace(new RegExp("^" + best.dial.split("").join("[^0-9]*")), "").replace(/^[\s\-.()]+/, "");
  return { dial: best.dial, number: rest };
}

// The world's most used currencies, each with the flag of its country (the euro has the European Union's).
const prodiCrmCurrencies = "USD,US,US dollar;EUR,EU,Euro;GBP,GB,Pound sterling;JPY,JP,Japanese yen;CHF,CH,Swiss franc;CAD,CA,Canadian dollar;AUD,AU,Australian dollar;NZD,NZ,New Zealand dollar;CNY,CN,Chinese yuan;HKD,HK,Hong Kong dollar;SGD,SG,Singapore dollar;INR,IN,Indian rupee;AED,AE,UAE dirham;SAR,SA,Saudi riyal;KWD,KW,Kuwaiti dinar;QAR,QA,Qatari riyal;BHD,BH,Bahraini dinar;OMR,OM,Omani rial;JOD,JO,Jordanian dinar;EGP,EG,Egyptian pound;TRY,TR,Turkish lira;ILS,IL,Israeli shekel;ZAR,ZA,South African rand;NGN,NG,Nigerian naira;KES,KE,Kenyan shilling;MAD,MA,Moroccan dirham;PKR,PK,Pakistani rupee;BDT,BD,Bangladeshi taka;IDR,ID,Indonesian rupiah;MYR,MY,Malaysian ringgit;THB,TH,Thai baht;VND,VN,Vietnamese dong;PHP,PH,Philippine peso;KRW,KR,South Korean won;BRL,BR,Brazilian real;MXN,MX,Mexican peso;ARS,AR,Argentine peso;CLP,CL,Chilean peso;COP,CO,Colombian peso;SEK,SE,Swedish krona;NOK,NO,Norwegian krone;DKK,DK,Danish krone;PLN,PL,Polish zloty;CZK,CZ,Czech koruna;HUF,HU,Hungarian forint;RON,RO,Romanian leu;RUB,RU,Russian ruble;UAH,UA,Ukrainian hryvnia".split(";").map((row) => { const [code, flag, name] = row.split(","); return { code, flag, name }; });
