/**
 * Leerpad voor een speler rond 1300 Elo. Elke les: korte uitleg, een voorbeeld en oefeningen.
 * De oefenpuzzels komen uit public/data/lesson-puzzles.json (open Lichess-puzzeldatabase, CC0),
 * per les gekozen op thema en moeilijkheid (zie scripts/build-lesson-puzzles.py).
 */
export interface Block {
  title: string;
  text: string;
}

export interface Demo {
  fen: string;
  /** goede antwoorden in SAN */
  answer: string[];
  vraag: string;
  /** uitleg nadat de zet gevonden is */
  na: string;
}

export interface Diagram {
  fen: string;
  caption: string;
  marks?: Record<string, 'good' | 'bad'>;
  flip?: boolean;
}

export interface Lesson {
  id: string;
  title: string;
  minutes: number;
  summary: string;
  explain: Block[];
  /** "zo herken je het" */
  check: string[];
  demo?: Demo;
  /** puur theorie: geen puzzels, wel diagrammen */
  diagrams?: Diagram[];
}

export interface Module {
  id: string;
  title: string;
  blurb: string;
  lessons: Lesson[];
}

export const MODULES: Module[] = [
  {
    id: 'tactiek',
    title: 'Tactiek: het fundament',
    blurb: 'Op dit niveau worden veel partijen beslist door tactiek. Deze tien patronen komen steeds terug. Begin hier.',
    lessons: [
      {
        id: 'vorken',
        title: 'Vorken',
        minutes: 12,
        summary: 'Eén stuk valt twee dingen tegelijk aan.',
        explain: [
          { title: 'Wat is een vork?', text: 'Eén stuk valt twee (of meer) stukken van de tegenstander tegelijk aan. Hij kan maar één ding oplossen, dus jij wint materiaal.' },
          { title: 'Wie kan vorken?', text: 'Het paard is de gevaarlijkste vorker: niemand kan zijn sprong blokkeren, en met schaak erbij moet de koning wijken. Maar ook een dame, een pion en een loper kunnen vorken. Een pion die twee stukken aanvalt, wint bijna altijd een stuk.' },
        ],
        check: [
          'Zoek twee doelen die onbeschermd zijn, of waarvan de waarde hoger is dan die van jouw vorker.',
          'Begin met schaak. Een vork met schaak wint bijna altijd iets, want de koning moet eerst reageren.',
          'Bekijk waar je paard in één sprong kan komen: valt hij daar koning, dame of toren aan?',
          'Controleer of je vorker zelf niet geslagen kan worden.',
        ],
        demo: {
          fen: 'q3k3/pp6/8/1N6/8/8/PPP5/4K3 w - - 0 1',
          answer: ['Nc7+'],
          vraag: 'Het witte paard staat op b5. Welke zet geeft schaak en valt ook de dame op a8 aan?',
          na: 'Nc7+ vorkt de koning op e8 en de dame op a8. Zwart moet de koning redden en verliest de dame voor een paard.',
        },
      },
      {
        id: 'pennen',
        title: 'Pennen',
        minutes: 12,
        summary: 'Een stuk kan niet weg omdat erachter iets belangrijkers staat.',
        explain: [
          { title: 'Wat is een pen?', text: 'Een stuk staat voor een waardevoller stuk op dezelfde lijn. Beweegt het weg, dan wordt het stuk erachter geslagen. Staat de koning erachter, dan mag het stuk helemaal niet bewegen (een absolute pen).' },
          { title: 'Een pen uitbuiten', text: 'Val het gepende stuk nog een keer aan. Het kan niet weg. Een pion die een gepend stuk aanvalt, is vaak al genoeg om een stuk te winnen. Bedenk ook dat een gepend stuk zijn eigen doelwitten niet meer beschermt.' },
        ],
        check: [
          'Zie je een lange lijn of diagonaal naar de koning of de dame van de tegenstander? Staat er één stuk tussen?',
          'Val het gepende stuk aan, het liefst met een pion of een goedkoper stuk.',
          'Welke velden of stukken werden alleen door het gepende stuk beschermd?',
          'Let op je eigen koning en dame: sta je zelf in een pen?',
        ],
        demo: {
          fen: '3qk3/pppp1ppp/5n2/6B1/4P3/8/PPPP1PPP/3QK3 w - - 0 1',
          answer: ['e5'],
          vraag: 'Het zwarte paard op f6 staat tussen de loper op g5 en de dame op d8. Welke pionzet wint materiaal?',
          na: 'e5 valt het gepende paard aan. Springt het weg, dan slaat de loper de dame op d8. Zwart verliest in elk geval een stuk.',
        },
      },
      {
        id: 'spiesen',
        title: 'Spiesen',
        minutes: 10,
        summary: 'Eerst het waardevolle stuk aanvallen, daarna pak je wat erachter staat.',
        explain: [
          { title: 'Wat is een spies?', text: 'Het omgekeerde van een pen. Je valt een waardevol stuk aan. Moet dat wegstappen, dan sla je het stuk dat erachter stond.' },
          { title: 'Wanneer werkt het?', text: 'Vooral met schaak: de koning moet wegstappen en jij pakt het stuk erachter. Lopers en torens zijn de spiesers. Diagonale lijnen zie je minder snel dan rijen en lijnen, dus kijk daar extra goed.' },
        ],
        check: [
          'Staan een koning en een toren of dame op één lijn of diagonaal?',
          'Kan een van mijn stukken met schaak op die lijn komen?',
          'Is het stuk achter de koning onbeschermd, of in elk geval minder waard dan de winst?',
        ],
        demo: {
          fen: '7r/8/8/4k3/8/8/PPPB4/6K1 w - - 0 1',
          answer: ['Bc3+'],
          vraag: 'De zwarte koning staat op e5 en zijn toren op h8, op dezelfde diagonaal. Welke zet wint de toren?',
          na: 'Bc3+ geeft schaak op de lange diagonaal. De koning moet wegstappen en daarna slaat de loper op h8 de toren.',
        },
      },
      {
        id: 'ontdekt',
        title: 'Ontdekte aanval en dubbel schaak',
        minutes: 12,
        summary: 'Een stuk stapt weg en laat een ander stuk aanvallen.',
        explain: [
          { title: 'Eén zet, twee dreigingen', text: 'Je verplaatst een stuk dat in de weg stond. Het stuk erachter (toren, loper of dame) valt nu aan. Het stuk dat wegstapt, kan zelf ook iets aanvallen of slaan. Zo ontstaan twee dreigingen in één zet.' },
          { title: 'Schaak is het sterkst', text: 'Is de ontdekte aanval schaak, dan moet de tegenstander eerst reageren en heeft jouw verplaatste stuk vrij spel. Bij dubbel schaak (twee stukken geven tegelijk schaak) kan alleen de koning zelf bewegen.' },
        ],
        check: [
          'Staat er een eigen stuk tussen mijn toren, loper of dame en de koning of dame van de tegenstander?',
          'Kan dat stuk bij het wegstappen een dame slaan of schaak geven?',
          'Is een dubbel schaak mogelijk? Dan is de aanval bijna altijd beslissend.',
        ],
        demo: {
          fen: '4k3/3q4/8/4N3/8/8/8/4R1K1 w - - 0 1',
          answer: ['Nxd7+'],
          vraag: 'De toren op e1 kijkt naar de zwarte koning, maar het paard staat in de weg. Welke zet wint de dame?',
          na: 'Nxd7+ slaat de dame en geeft tegelijk ontdekt schaak met de toren. Zwart kan het paard terugslaan, maar heeft dan zijn dame verloren voor een paard.',
        },
      },
      {
        id: 'weglokken',
        title: 'Weglokken en lokken',
        minutes: 12,
        summary: 'Dwing een verdediger weg, of lok een stuk naar een slecht veld.',
        explain: [
          { title: 'Weglokken', text: 'Een stuk heeft een belangrijke taak, bijvoorbeeld een ander stuk beschermen of een mat voorkomen. Jij dwingt het weg van die taak, vaak met een offer of een schaak. Daarna valt het doelwit.' },
          { title: 'Lokken', text: 'Bij lokken dwing je een stuk, vaak de koning, naar een veld waar het in een vork, spies of mat terechtkomt. Het offer is dan het middel om de tegenstander ergens heen te dwingen.' },
        ],
        check: [
          'Welk stuk van de tegenstander beschermt iets belangrijks of voorkomt een mat?',
          'Kan ik dat stuk slaan of aanvallen zodat het zijn plek moet verlaten?',
          'Welk offer dwingt de koning naar een gevaarlijk veld?',
        ],
      },
      {
        id: 'verdediger',
        title: 'De verdediger verwijderen',
        minutes: 10,
        summary: 'Wie een stuk beschermt, kan zelf geslagen of verjaagd worden.',
        explain: [
          { title: 'Weg met de beschermer', text: 'Slaat of verjaag je de verdediger van een stuk, dan staat dat stuk onbeschermd. Tel aanvallers en verdedigers: heeft een stuk maar één beschermer, dan is die beschermer het eigenlijke doelwit.' },
          { title: 'Een lijn vrijmaken', text: 'Soms staat een stuk van jezelf in de weg van een sterke zet. Speel het met tempo weg (schaak of een dreiging), zodat de lijn voor je toren, loper of dame vrijkomt.' },
        ],
        check: [
          'Welke stukken worden maar door één stuk beschermd?',
          'Kan ik dat ene stuk slaan, ook als dat een ruil kost?',
          'Staat er een eigen stuk in de weg dat met schaak weg kan?',
        ],
      },
      {
        id: 'gevangen',
        title: 'Gevangen stukken',
        minutes: 10,
        summary: 'Een stuk zonder vluchtveld is verloren.',
        explain: [
          { title: 'Geen uitweg', text: 'Een stuk waarvan alle vluchtvelden zijn aangevallen of bezet, is gevangen. Het meest gevaar lopen lopers die pionnen op de rand slaan, en dames of torens die ver in vijandelijk gebied komen.' },
          { title: 'Een stuk vangen', text: 'Neem eerst vluchtvelden weg met pionnen en stukken. Val het stuk daarna aan met een goedkoper stuk. Let ook op je eigen stukken: haal er geen diep naar binnen zonder een weg terug.' },
        ],
        check: [
          'Hoeveel velden heeft het stuk nog? Zijn ze allemaal aangevallen?',
          'Kan ik met één zet de laatste uitweg afsluiten?',
          'Staat een stuk van mij op zo’n gevaarlijk veld (a7, h7, de rand)?',
        ],
      },
      {
        id: 'loshangend',
        title: 'Losse stukken',
        minutes: 10,
        summary: 'Onbeschermd betekent gratis. Zie het bij hem én bij jezelf.',
        explain: [
          { title: 'Los is gratis', text: 'Een onbeschermd stuk kun je zomaar pakken. Op dit niveau worden veel partijen beslist doordat iemand een stuk laat hangen. De snelste winst is vaak gewoon een stuk dat niemand beschermt.' },
          { title: 'Elke zet kijken', text: 'Vóór je zet: welke stukken van de tegenstander zijn niet gedekt? Na je zet: kan hij nu iets van mij pakken? Dat zijn twee vragen van een paar seconden en ze voorkomen de meeste blunders.' },
        ],
        check: [
          'Bekijk elk stuk van de tegenstander: wie beschermt het?',
          'Bekijk daarna elk stuk van jou: wie beschermt het?',
          'Controleer of mijn zet niets ongedekt achterlaat.',
        ],
      },
      {
        id: 'tussenzet',
        title: 'De tussenzet',
        minutes: 10,
        summary: 'Voor je terugslaat: heb je iets sterkers?',
        explain: [
          { title: 'Eerst iets anders', text: 'Je tegenstander verwacht dat je terugslaat of verder gaat met een ruil. Jij speelt eerst een andere sterke zet, meestal schaak of een dreiging, en slaat daarna. Het materiaal komt vaak met rente terug.' },
          { title: 'Wanneer denk je eraan?', text: 'Elke keer dat iemand een stuk slaat en jij automatisch wilt terugslaan, vraag je: heb ik eerst een sterker schaak of een dreiging? Die ene seconde nadenken wint veel materiaal.' },
        ],
        check: [
          'Moet ik nu echt terugslaan, of is er een schaak dat eerst beter is?',
          'Heeft mijn tegenstander een stuk hangen dat nu meer waard is?',
        ],
      },
      {
        id: 'offers',
        title: 'Offers',
        minutes: 12,
        summary: 'Geef materiaal, krijg meer terug.',
        explain: [
          { title: 'Wanneer is een offer goed?', text: 'Een offer is goed als je materiaal terugwint, mat geeft, of een beslissende aanval krijgt. Reken altijd de hele variant, vooral de antwoorden van de tegenstander die jou het meest pijn doen.' },
          { title: 'Reken in dwingende zetten', text: 'Begin je berekening bij schaakjes, slagen en dreigingen. Een offer waarbij de tegenstander een goede, rustige reactie heeft, is meestal geen offer maar een blunder.' },
        ],
        check: [
          'Wat levert het offer op: mat, een vork, een open koning, een vrijpion?',
          'Moet de tegenstander slaan, of kan hij het offer negeren?',
          'Wat is mijn winst als hij het beste antwoord kiest?',
        ],
      },
    ],
  },
  {
    id: 'mat',
    title: 'Mat zien',
    blurb: 'Matpatronen herkennen is de snelste manier om partijen te winnen, en de snelste manier om te voorkomen dat je er zelf eentje verliest.',
    lessons: [
      {
        id: 'mat1',
        title: 'Mat in 1',
        minutes: 8,
        summary: 'De snelle controle: heb ik mat, heeft hij mat?',
        explain: [
          { title: 'Elke zet twee vragen', text: 'Kan ik mat geven? Kan mijn tegenstander mat geven als ik niets doe? Het kost drie seconden en het scheelt al snel een paar partijen.' },
          { title: 'Hoe kijk je?', text: 'Loop alle schaakjes langs. Welke vluchtvelden heeft de koning nog? Zijn ze bezet door eigen stukken of aangevallen? Kan het schaak geblokkeerd of geslagen worden?' },
        ],
        check: [
          'Welke schaakjes heb ik? Doe ze alle na.',
          'Welke velden bestrijdt de koning nog, en zijn die aangevallen of bezet?',
          'Kan een stuk het schaak blokkeren of het schaakgevende stuk slaan?',
        ],
      },
      {
        id: 'mat2',
        title: 'Mat in 2',
        minutes: 12,
        summary: 'Een dwingende zet voorbereiden, dan mat.',
        explain: [
          { title: 'Dwingend beginnen', text: 'Bij mat in 2 begin je bijna altijd met een zet die de tegenstander weinig keuze laat: schaak, een slag of een dreiging. Zo hoef je maar weinig antwoorden te rekenen.' },
          { title: 'Rekenen', text: 'Bekijk elk mogelijk antwoord van de tegenstander en zoek bij elk daarvan de matzet. Lukt dat niet voor één antwoord, dan is de zet niet goed.' },
        ],
        check: [
          'Welke zetten geven schaak? Welke slaan iets belangrijks?',
          'Welke antwoorden heeft de koning daarna nog?',
          'Is er voor elk antwoord een matzet?',
        ],
      },
      {
        id: 'achterste-rij',
        title: 'Mat op de achterste rij',
        minutes: 10,
        summary: 'De koning zit opgesloten achter zijn eigen pionnen.',
        explain: [
          { title: 'Het patroon', text: 'Een koning die achter zijn eigen pionnen staat, kan nergens heen. Een toren of dame die schaak geeft op de achterste rij is dan meteen mat. Het komt op dit niveau regelmatig voor.' },
          { title: 'Zo voorkom je het', text: 'Maak een luikje met h3 of h6 (of g3 en g6), of houd een toren op de achterste rij. Kijk ook naar je tegenstander: staat zijn koning zo, dan is een toren die naar de achterste rij kan, een gevaarlijk wapen.' },
        ],
        check: [
          'Heeft de koning een vluchtveld, een luikje?',
          'Kan een van mijn torens of mijn dame de achterste rij bereiken?',
          'Staat er een stuk van de tegenstander dat die rij beschermt? Kan ik dat wegsturen?',
        ],
        demo: {
          fen: '6k1/5ppp/8/8/8/8/8/3R2K1 w - - 0 1',
          answer: ['Rd8#'],
          vraag: 'De zwarte koning zit achter zijn eigen pionnen. Welke zet geeft mat?',
          na: 'Rd8# is mat: de koning kan niet naar f8, g7 of h8 en niets kan het schaak blokkeren. Zo’n luikje op h6 had hem gered.',
        },
      },
      {
        id: 'mat3',
        title: 'Mat in 3',
        minutes: 12,
        summary: 'Reken door in dwingende zetten.',
        explain: [
          { title: 'Eerst schaakjes', text: 'Bij mat in 3 is de eerste zet vaak een offer of schaak. Beperk je tot dwingende zetten: dan heeft de tegenstander weinig keuze en kun je het goed uitrekenen.' },
          { title: 'Schrijf het uit', text: 'Zeg de variant in gedachten volledig op: zet, antwoord, zet, antwoord, mat. Zie je op de laatste stelling echt mat? Zo ja, dan klopt het.' },
        ],
        check: [
          'Welke schaakjes en offers zijn er?',
          'Welk antwoord is voor de tegenstander het lastigst?',
          'Zie ik aan het eind echt mat, of hoop ik erop?',
        ],
      },
      {
        id: 'koningsaanval',
        title: 'Aanval op de koning',
        minutes: 14,
        summary: 'Meer aanvallers dan verdedigers, en een open koning.',
        explain: [
          { title: 'Wanneer aanvallen?', text: 'Een aanval op de koning werkt als je meer stukken bij de koning hebt dan hij verdedigers, als zijn pionnenschild kapot is, en als je dwingend kunt spelen. Zonder die drie dingen kost een aanval meestal materiaal.' },
          { title: 'Tips', text: 'Open lijnen naar de koning maken je aanval sterk. Offers die de pionnen voor de koning slopen, zijn vaak de sleutel. Haal je dame er pas bij als het kan, en zorg dat je eigen koning veilig staat.' },
        ],
        check: [
          'Tel aanvallers en verdedigers bij zijn koning.',
          'Welke lijnen of velden kan ik openen?',
          'Welk offer sloopt zijn pionnenschild?',
        ],
      },
      {
        id: 'gesmoord',
        title: 'Gesmoord mat',
        minutes: 8,
        summary: 'Een paard geeft mat aan een koning die door eigen stukken is omringd.',
        explain: [
          { title: 'Het patroon', text: 'De koning staat in de hoek en wordt door zijn eigen stukken ingesloten. Een paard geeft schaak en omdat niets de koning kan helpen, is het mat. Vaak gaat er een damesoffer aan vooraf, om de koning of een stuk naar de hoek te dwingen.' },
          { title: 'Herkennen', text: 'Zie je een koning in de hoek met eigen stukken (toren, pionnen) ernaast, en kan een paard die hoek bereiken? Dan is dit je patroon.' },
        ],
        check: [
          'Staat de koning in een hoek en zijn de buurvelden door eigen stukken bezet?',
          'Kan een van mijn paarden een schaakveld bereiken?',
          'Welk offer dwingt het laatste stuk de koning te omringen?',
        ],
      },
    ],
  },
  {
    id: 'blunders',
    title: 'Niet meer blunderen',
    blurb: 'Op dit niveau gaan veel punten verloren door blunders. Deze routine is een van je belangrijkste vaardigheden.',
    lessons: [
      {
        id: 'routine',
        title: 'De routine voor elke zet',
        minutes: 15,
        summary: 'Vier vragen die de meeste blunders voorkomen.',
        explain: [
          { title: 'De vier vragen', text: '1. Wat deed mijn tegenstander net, en wat dreigt hij nu? 2. Welke schaakjes, slagen en dreigingen heb ik zelf? 3. Zijn al mijn stukken beschermd? 4. Als ik mijn zet speel, wat kan hij dan?' },
          { title: 'Waarom het werkt', text: 'Vrijwel elke blunder op dit niveau is een stuk dat laat hangen, een mat die wordt gemist of een schaak dat niet gezien wordt. Deze vragen vangen die drie dingen. Je hoeft ze niet bij elke zet uitgebreid te doen, maar je moet ze doen.' },
          { title: 'Verdedigen', text: 'De oefeningen hieronder zijn verdedigingspuzzels: de tegenstander dreigt iets, en jij moet de enige zet vinden die dat voorkomt. Vraag eerst wat hij dreigt, en zoek dan pas je zet.' },
        ],
        check: [
          'Wat dreigt hij? Elke slag, elk schaak, elke vork.',
          'Welke van mijn stukken zijn onbeschermd?',
          'Verslechtert mijn zet iets, bijvoorbeeld door een stuk te laten hangen?',
          'Past mijn zet bij een plan, of speel ik maar wat?',
        ],
      },
    ],
  },
  {
    id: 'eindspel',
    title: 'Eindspel',
    blurb: 'Eindspelen zijn rekenwerk en kennis. Wie de basis kent, haalt winst of remise uit stellingen waar anderen opgeven.',
    lessons: [
      {
        id: 'pionneneindspel',
        title: 'Pionneneindspel',
        minutes: 15,
        summary: 'De koning is hier een sterk stuk. Tempo telt.',
        explain: [
          { title: 'De koning werkt mee', text: 'In het eindspel is je koning geen kwetsbaar stuk meer maar een sterke strijder. Breng hem naar het midden en naar de pionnen die ertoe doen.' },
          { title: 'Oppositie en vierkant', text: 'Staan de twee koningen met één veld ertussen tegenover elkaar, dan heeft degene die niet aan zet is de oppositie. Een vrijpion promoveert als de vijandelijke koning buiten het vierkant staat. Reken in tempi: wie komt eerst?' },
          { title: 'Meer oefenen', text: 'Onder Puzzels vind je eindspelen die je tegen Stockfish kunt uitspelen, zoals koning en pion tegen koning, om de theorie echt te leren.' },
        ],
        check: [
          'Hoeveel zetten heeft elke vrijpion nodig, en hoe snel is de koning ernaartoe?',
          'Wie heeft de oppositie, en kan ik die winnen of behouden?',
          'Moet ik een pion opofferen om de koning te laten binnenkomen?',
        ],
      },
      {
        id: 'torens',
        title: 'Torenseindspelen',
        minutes: 15,
        summary: 'De meest voorkomende eindspelen. Houd je toren actief.',
        explain: [
          { title: 'Actief boven passief', text: 'Een toren die achter een eigen pion staat, doet weinig. Torens horen achter vrijpionnen, van jou én van de tegenstander, en op open lijnen. Een actieve toren is vaak meer waard dan een pion.' },
          { title: 'Bekende stellingen', text: 'De Lucena-stelling laat je zien hoe je een vrijpion op de 7e rij promoveert (de brug). De Philidor-stelling is de standaardmanier om remise te houden. Beide staan als oefening onder Puzzels.' },
        ],
        check: [
          'Staat mijn toren actief, of passief?',
          'Waar staat de koning van de tegenstander ten opzichte van de vrijpion?',
          'Kan ik mijn toren achter de vrijpion zetten?',
        ],
      },
      {
        id: 'promotie',
        title: 'Vrijpionnen en promotie',
        minutes: 12,
        summary: 'Een vrijpion is een sterk wapen. Houd hem in leven en breng hem naar voren.',
        explain: [
          { title: 'Wat is een vrijpion?', text: 'Een pion zonder vijandelijke pionnen op zijn lijn of de buurlijnen die hem kunnen tegenhouden. Zo’n pion dwingt de tegenstander stukken aan te voeren om hem te stoppen.' },
          { title: 'Hoe gebruik je hem?', text: 'Steun hem met de koning en de stukken, en blokkeer de velden voor hem niet met eigen stukken. Bedenk ook hoe je de promotie kunt dreigen te gebruiken om iets anders te winnen (tempo).' },
        ],
        check: [
          'Heb ik of heeft hij een vrijpion?',
          'Welke stukken moeten hem stoppen, en kan ik die wegsturen?',
          'Kan ik met promotie dreigen en zo materiaal winnen?',
        ],
      },
      {
        id: 'lopers-paarden',
        title: 'Lopers en paarden in het eindspel',
        minutes: 12,
        summary: 'Welk stuk heeft waar de voorkeur?',
        explain: [
          { title: 'Loper of paard?', text: 'In open stellingen met pionnen aan beide vleugels is de loper vaak sterker. In gesloten stellingen is een paard dat een goede buitenpost bezet, soms beter. Een slechte loper (veel eigen pionnen op zijn kleur) is vaak weinig waard.' },
          { title: 'Lopers van verschillende kleur', text: 'Staan er alleen lopers op het bord en zijn het lopers van verschillende kleur, dan is het eindspel vaak remise, ook met een pion meer. Weet dat voordat je zo’n eindspel ingaat of ontwijkt.' },
        ],
        check: [
          'Is de stelling open of gesloten?',
          'Zijn mijn pionnen op de kleur van mijn loper?',
          'Heb ik een goede buitenpost voor mijn paard?',
        ],
      },
    ],
  },
  {
    id: 'omzetten',
    title: 'Winst omzetten',
    blurb: 'Een voordeel hebben is iets anders dan winnen. Deze lessen helpen om gewonnen partijen echt binnen te halen.',
    lessons: [
      {
        id: 'omzetten',
        title: 'Een voordeel afmaken',
        minutes: 14,
        summary: 'Hou het simpel: ruil af en geef geen tegenspel.',
        explain: [
          { title: 'Vier regels', text: '1. Sta je voor, dan ruil je stukken (niet pionnen). 2. Geef de tegenstander geen tegenspel, zoek eerst wat hij wil. 3. Kies de eenvoudigste winst, niet de mooiste. 4. Houd je koning veilig terwijl je aanvalt.' },
          { title: 'Waar het misgaat', text: 'De meeste spelers verliezen een gewonnen stelling door te riskante aanvallen, door te vroeg een gewonnen eindspel in te gaan zonder te rekenen, of door een blunder omdat de aandacht verslapt. Behandel een goede stelling met dezelfde zorg als een slechte.' },
        ],
        check: [
          'Kan ik op een veilige manier ruilen?',
          'Wat is het beste dat mijn tegenstander nog kan doen?',
          'Is er een eenvoudigere route naar de winst?',
        ],
      },
      {
        id: 'stille-zetten',
        title: 'De stille zet',
        minutes: 12,
        summary: 'Zonder schaak of slag, maar met een dreiging.',
        explain: [
          { title: 'Wat is een stille zet?', text: 'Een zet zonder schaak of slag die toch een sterke dreiging klaarzet of de verdediging onmogelijk maakt. Ze zijn lastig te vinden omdat we vooral naar schaakjes en slagen kijken.' },
          { title: 'Hoe zoek je ze?', text: 'Als er geen dwingende zet is, vraag je: wat wil mijn tegenstander, en welke zet neemt dat weg? Of: welk stuk staat het slechtst, en waar moet het heen?' },
        ],
        check: [
          'Zijn er echt geen dwingende zetten?',
          'Welke dreiging kan ik klaarzetten die hij niet kan ontlopen?',
        ],
      },
      {
        id: 'zugzwang',
        title: 'Zugzwang',
        minutes: 10,
        summary: 'Wie aan zet is, kan alleen maar slechter worden.',
        explain: [
          { title: 'Dwang om te zetten', text: 'In schaken moet je zetten, ook als elke zet je stelling verslechtert. Dat heet zugzwang. Het komt vooral in eindspelen voor, waar de koning en weinig stukken over zijn.' },
          { title: 'Hoe gebruik je het?', text: 'Neem alle veilige zetten van de tegenstander weg, en wacht met een eigen wachtzet tot hij moet zetten. Het draait vaak om oppositie en een tempo hebben.' },
        ],
        check: [
          'Welke zetten heeft de tegenstander nog? Zijn ze allemaal slecht?',
          'Heb ik een wachtzet die niets verslechtert?',
        ],
      },
    ],
  },
  {
    id: 'strategie',
    title: 'Strategie en plannen',
    blurb: 'Tactiek beslist veel partijen, maar met goede basisprincipes kom je vaker in stellingen waar de tactiek voor jou werkt.',
    lessons: [
      {
        id: 'stukactiviteit',
        title: 'Actieve stukken en buitenposten',
        minutes: 10,
        summary: 'Ontwikkel, centraliseer en verbeter je slechtste stuk.',
        explain: [
          { title: 'Principes', text: 'Ontwikkel je stukken naar actieve velden, rokeer op tijd en verbind je torens. Verbeter steeds je slechtste stuk: dat is vaak de beste zet als er geen tactiek is.' },
          { title: 'Buitenposten', text: 'Een veld dat de tegenstander niet met een pion kan aanvallen, is een goede plek voor een paard. Zo’n buitenpost in het centrum (vaak d5 of e5) is lastig te verdrijven.' },
        ],
        check: [
          'Welk van mijn stukken staat het slechtst, en waar kan het naartoe?',
          'Zijn alle stukken ontwikkeld en staat mijn koning veilig?',
          'Is er een veld waar mijn paard niet meer door een pion verdreven kan worden?',
        ],
        diagrams: [
          {
            fen: 'r1bq1rk1/pp3ppp/3p1n2/3N4/8/8/PPP2PPP/R1BQ1RK1 w - - 0 1',
            caption: 'Het paard op d5 kan niet meer door een zwarte c- of e-pion worden verdreven: zwart heeft die pionnen niet meer. Dat is een buitenpost.',
            marks: { d5: 'good' },
          },
        ],
      },
      {
        id: 'pionstructuur',
        title: 'Pionstructuur',
        minutes: 12,
        summary: 'Pionnen vergeten niet: ze bepalen waar je stukken heen kunnen.',
        explain: [
          { title: 'Zwakke pionnen', text: 'Een geïsoleerde pion (geen pionnen op de buurlijnen) en een dubbelpion zijn vaak zwak, omdat ze geen steun hebben. Het veld ervoor is een mooie plek voor een stuk van de tegenstander.' },
          { title: 'Goede en slechte lopers', text: 'Staan je pionnen vooral op de kleur van je loper, dan is die loper slecht: hij loopt tegen zijn eigen pionnen aan. De loper die op de andere kleur loopt, is vaak veel beter.' },
        ],
        check: [
          'Zijn er zwakke of geïsoleerde pionnen, bij mij of bij hem?',
          'Op welke kleur staan mijn pionnen, en is mijn loper daardoor slecht?',
          'Kan ik een stuk op het veld voor zijn zwakke pion zetten?',
        ],
        diagrams: [
          {
            fen: 'r1bq1rk1/pp2bppp/2n1pn2/8/2BP4/2N2N2/PP3PPP/R1BQ1RK1 w - - 0 1',
            caption: 'De witte pion op d4 is geïsoleerd: er staan geen witte pionnen op de c- of e-lijn. Het veld ervoor, d5, is een mooi veld voor een zwart stuk.',
            marks: { d4: 'bad', d5: 'good' },
          },
          {
            fen: '4k3/8/8/4P3/3P4/2P5/8/2B1K3 w - - 0 1',
            caption: 'Alle witte pionnen staan op donkere velden, net als de loper op c1. Die loper heeft weinig ruimte: een slechte loper.',
            marks: { c1: 'bad' },
          },
        ],
      },
      {
        id: 'open-lijnen',
        title: 'Open lijnen en de zevende rij',
        minutes: 10,
        summary: 'Torens willen ruimte. Geef ze open lijnen.',
        explain: [
          { title: 'Torens op open lijnen', text: 'Torens zijn het sterkst op open lijnen (lijnen zonder pionnen). Zoek zo’n lijn, zet er een toren op en laat de tweede toren volgen.' },
          { title: 'De zevende rij', text: 'Een toren op de zevende rij (de tweede rij van de tegenstander) valt pionnen aan en sluit de koning op. Vaak is dat genoeg voor winst, of in elk geval voor een sterk initiatief.' },
        ],
        check: [
          'Welke lijnen zijn open of halfopen?',
          'Kan een toren van mij daar naartoe, en kan ik daarna een tweede toren laten volgen?',
          'Kan ik een toren naar de zevende rij brengen?',
        ],
        diagrams: [
          {
            fen: 'r5k1/1R3ppp/8/8/8/8/5PPP/6K1 w - - 0 1',
            caption: 'De witte toren op b7 staat op de zevende rij. Hij valt de pionnen aan en houdt de zwarte koning vast.',
            marks: { b7: 'good' },
          },
        ],
      },
      {
        id: 'plannen',
        title: 'Een plan maken',
        minutes: 12,
        summary: 'Als er geen tactiek is, wat dan?',
        explain: [
          { title: 'Vier vragen voor een plan', text: '1. Wat wil mijn tegenstander? 2. Waar zijn zijn zwakke punten (pionnen, velden, koning)? 3. Welk van mijn stukken staat het slechtst? 4. Welke stukken wil ik ruilen en welke houden?' },
          { title: 'Ruilen met een doel', text: 'Ruil de stukken van de tegenstander die zijn stelling actief maken, en houd je eigen goede stukken. Ruil bij materiaalvoordeel af. Staat je koning onveilig, ruil dan juist zijn aanvallende stukken.' },
        ],
        check: [
          'Wat is mijn zwakste stuk, en hoe verbeter ik het?',
          'Waar heeft hij een zwak punt dat ik kan aanvallen?',
          'Welke ruil helpt mij, en welke hem?',
        ],
      },
    ],
  },
];

export const ALL_LESSONS: (Lesson & { module: string })[] = MODULES.flatMap((m) => m.lessons.map((l) => ({ ...l, module: m.id })));
export const lessonById = (id: string) => ALL_LESSONS.find((l) => l.id === id);
