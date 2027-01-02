# Softwareonderhoud en beveiliging

## Beheerafspraken

- Dagelijkse controle van website- en Studio-dependencies.
- Geen automatische software-installaties of updates.
- Softwareversies zijn gebaseerd op de project-lockfiles.
- Administrator en contentmanager mogen rapportages lezen.
- Leden hebben geen toegang tot onderhoudsrapportages.
- Technisch onderhoud wordt buiten de rapportage uitgevoerd.
- Ontbrekende metingen worden niet als nul gepresenteerd.

## Historische beveiligingsmeldingen - opgelost

Baseline 11 december 2026:

- Dependabot 112, 113 en 114.
- css-what 6.2.2, ernst medium.
- Eerste gecorrigeerde versie: 8.1.0.
- Reguliere audit-fix heeft de meldingen niet opgelost.
- Geen geforceerde overrides of ongecontroleerde downgrades.
- Werkelijke blootstelling vereist aanvullende beoordeling.

De herstelroute is op 12 december 2026 geaccepteerd
en via PR 124 gepubliceerd.

De onderhoudsmeting van die datum bevestigde nul
openstaande Dependabot-meldingen.

## Uitgesteld onderhoud

- Major-updates.
- Reguliere updates zonder concrete noodzaak.
- DMARC-configuratie.

## Automatisering

De dagelijkse workflow gebruikt een afzonderlijk
onderhoudstoken en de bestaande rapportage-public-key.

De workflow vereist geen service-role-key en schrijft
uitsluitend softwaremetingen via de daarvoor bestemde RPC.

De onderhoudsworkflow is operationeel in productie.
De reguliere workflow gebruikt bestaande credentials.
Voor normale rapportage is geen nieuw persoonlijk
Supabase Access Token vereist.

Controleer de beschikbare GitHub Actions-quota.

De bestaande Lighthouse-rapportage blijft ongewijzigd.

## Acceptatie

Controleer uitsluitend de nieuwe onderhoudsfunctionaliteit,
server-side autorisaties, foutafhandeling en automatisering.
Eerder geaccepteerde handmatige tests worden niet herhaald.

## Risicogestuurd onderhoud

Beleidsversie 2, gepubliceerd op 17 december 2026.

Beschikbare major-updates worden onderscheiden van
actieve onderhoudsachterstand.

Versiegebonden onderhoudsbesluiten vereisen een
volledige actuele meting en passende beveiligingsstatus.

Nieuwe versies, verlopen besluiten en relevante
beveiligingsinformatie vereisen herbeoordeling.

De beoordeling onderscheidt:

- Uitstelrisico.
- Updaterisico.
- Cumulatief risico.
- Afhankelijkheidsrisico.
- Onzekerheid door ontbrekende gegevens.

### Signaleringsgrenzen

- Groen: geen bekende afwijkingen.
- Geel: reguliere updates of lagere beveiligingsmeldingen.
- Oranje: niet-beoordeelde major-update, ingrijpende herstelroute of cumulatie.
- Rood: hoge of kritieke beveiligingsmeldingen.
- Onbekend: ontbrekende of verouderde metingen.

Cumulatieve signalering:

- Drie unieke lage of medium-advisories in hetzelfde pakket.
- Drie updates binnen een vooraf bepaalde softwarefamilie.
- Vijf versieverschillen binnen een projectonderdeel.
- Acht versieverschillen over het gehele project.

De grenzen zijn configureerbaar in scripts/software-risk.cjs.

Een verhoogde prioriteit is een beheersignaal en geen bewijs
van daadwerkelijke incompatibiliteit of kritieke blootstelling.

Softwarefamilies zijn voorlopige samenhanggroepen.
De werkelijke technische afhankelijkheidsketen, release notes,
exploitbaarheid en peer dependencies vereisen beoordeling.

Dubbele advisories worden niet als afzonderlijke meldingen geteld.

Een hoge of kritieke melding wordt niet onderdrukt wanneer
andere meetgegevens ontbreken.

### Actieve signalering

De dagelijkse workflow gebruikt een GitHub-issue voor actieve
onderhoudssignalering. Een bestaande melding wordt bijgewerkt
bij een gewijzigde relevante risicosituatie.

Ongewijzigde situaties leiden niet tot een nieuwe melding.

Het issue bevat geen gedetailleerde kwetsbaarheidsinformatie.
Die informatie blijft in de beveiligde beheerdersrapportage.

De ontvangst van GitHub-notificaties moet bij de eerste
productie-uitvoering worden vastgesteld.

Er worden geen automatische software-updates uitgevoerd.

## Compacte rapportage en concrete prioriteiten

Beheertermijnen:

- Groen / laag: regulier onderhoud.
- Geel / middel: beoordeling binnen 30 dagen.
- Oranje / hoog: beoordeling binnen 7 dagen.
- Rood / kritiek of urgent: beoordeling binnen 24 uur.
- Grijs / onbekend: meetgegevens of bewijs aanvullen.

De bronclassificatie van een individuele kwetsbaarheid
blijft onderscheiden van de onderhoudsprioriteit.

Meerdere medium-meldingen kunnen een hoge gezamenlijke
onderhoudsprioriteit opleveren. Dit betekent niet dat
hun afzonderlijke CVSS-classificatie kritiek wordt.

Unieke beveiligingsmeldingen worden gegroepeerd.
Afgeleide pakketrecords worden apart weergegeven.

Onderzoek 11 december 2026:

- https://github.com/advisories/GHSA-9j36-46c5-8qff
- https://github.com/advisories/GHSA-2xp8-p559-r942
- https://github.com/advisories/GHSA-4x64-245j-54h4
- https://www.sanity.io/docs/studio/upgrade
- https://www.sanity.io/docs/help/upgrade-packages

Voor css-what is 8.1.0 de bekende herstelversie.
Dit beschrijft de historische situatie van 11 december 2026.
Op 12 december is een compatibele herstelroute
gevalideerd en gepubliceerd.

De bekende kwetsbaarheden zijn medium.
De gezamenlijke onderhoudsprioriteit is hoog.
Projectspecifieke exploitatie is niet aangetoond.

Nieuwe advisories worden dagelijks automatisch opgehaald
via npm audit. Niet eerder beoordeelde impact wordt expliciet
als onbekend weergegeven; er wordt geen impact verzonnen.

De rapportage bevat bronlinks voor verificatie.
Er worden geen software-updates automatisch uitgevoerd.

## Afhandeling en actuele actielijst

De actuele rapportage toont alleen openstaande acties.
Softwareversies, historie, beveiligingsdetails en
uitgestelde acties zijn afzonderlijk opvraagbaar.

Administrators registreren besluiten met onderbouwing.
Contentmanagers beschikken uitsluitend over leesrechten
voor technisch onderhoud.

Een actie wordt automatisch opgelost verklaard wanneer
deze ontbreekt in een volledige succesvolle vervolgmeting.

Bij gewijzigde meetgegevens wordt een eerder afgehandelde
of uitgestelde actie conservatief opnieuw geopend.

Een verlopen uitsteltermijn maakt de actie opnieuw zichtbaar.
Kritieke en onbekende risico's mogen niet worden onderdrukt.

De historie registreert aanmaak, wijziging, besluiten,
heropening en geverifieerd herstel. De historiepagina
toont maximaal twintig records per pagina.

De automatische GitHub-signalering gebruikt de actuele
acties na server-side reconciliatie.

Een mislukte of onvolledige meting mag nooit leiden tot
automatisch afsluiten van bestaande acties.

Er worden geen software-updates automatisch uitgevoerd.

## Autorisatiecontract onderhoudsacties

Supabase Auth gebruikt profiles.auth_user_id.
De interne profielidentificatie profiles.id is geen
Supabase Auth-identiteit.

De bestaande managerguard en administratorguard worden
hergebruikt zonder wijzigingen aan deze functies.

De transactionele PostgreSQL-validatie gebruikt bestaande
Auth-identiteiten en gesimuleerde JWT-claims.

## Vrijgave V22 - 17 december 2026

- Pull request: 125.
- Productiecommit: 7493dbf8b2b4af5e2006bad0fd3c382ddc2d409a.
- GitHub CI: 50004806897, geslaagd.
- Onderhoudsworkflow: 50017355539, geslaagd.
- Productiesmoketest: 4/4 geslaagd.
- Functionele rapportageacceptatie: geslaagd.
- Geen nieuwe databasemigraties.
- Nieuwe transactionele databasevalidatie niet uitgevoerd.
- Restrisico expliciet geaccepteerd bij productievrijgave.

### Onderhoudsbesluiten

- Node.js-types: runtime-major 24 volgen.
- dotenv: compatibiliteitsonderzoek voor 31 januari 2027.
- Sanity Studio en Vision: gezamenlijk onderzoek voor
  31 januari 2027.
- TypeScript: herbeoordeling uiterlijk 31 maart 2027.
- Reguliere updates: gebundeld onderhoud.

Een geplande beleidsbeoordeling is geen afgeronde upgrade.
Een afgesloten generieke major-melding betekent niet dat
alle onderliggende updates zijn uitgevoerd.

### Termijnweergave

Een specifieke beleidsdatum vervangt bij prioriteit middel
de generieke termijn van 30 dagen.

De termijnen voor hoge, kritieke en onbekende risico's
blijven van toepassing.

Handmatig uitstel blijft gebonden aan de bestaande
server-side autorisatie en de maximale termijn van 90 dagen.

### Structurele uitvoeringsafspraken

- PowerShell 5.1 in VS Code.
- Afzonderlijke werkmappen voor Spontaan en Evidasure.
- Geen automatische package-upgrades.
- Eerder gevalideerd bewijs hergebruiken bij ongewijzigde scope.
- Geen tijdelijke toegangstokens opslaan in documentatie.
- Acceptatiebewijs koppelen aan kandidaatcommit.
- Onderhoudshistorie behouden.

## Onderhoudskandidaat 1 januari 2027 (nog niet vrijgegeven)

- Basis: GitHub main `22ac9ff15614e52ae386f49897067bcb452e6377`.
- Website: Playwright 1.66.1, Supabase JS 2.121.0, dotenv 18.0.10,
  Lighthouse 13.9.1 en ws 8.23.4; Puppeteer Core 26.3.0 via Lighthouse.
- Studio: Sanity en Vision 7.1.0, React-types 19.3.4, Prettier 3.10.3,
  TypeScript 6.0.3, js-yaml 3.15.3, minimatch 11.0.33, tar 8.2.4 en ws 8.23.4.
- TypeScript 7.1.2 is beproefd maar faalt in bestaande ESLint-tooling;
  TypeScript 6.0.3 voldoet aan de peer range van typescript-eslint.
- Node.js 24.24.0 en bijbehorende typen 24.19.5 behouden conform beleid.
- Lokale npm-audit: website 1 naar 0, Studio 17 naar 0 pakketrecords.
- Gerichte Node-regressie 204/204; aanvullende Studio-/schemacontracten
  35/35; CMS-fixtureregressie 58/58; overige contract- en regresstests
  184/184; totaal 481/481. Studio TypeScript- en ESLint-controles geslaagd.
- Websitebuild met lokale testfixtures geslaagd; geen productiemetingen.
- Sanity Studio-build geslaagd met development- en production-configuratie,
  schone HOME, zonder gebruikerscredentials en met telemetry uitgeschakeld.
- Schone offline npm ci (zonder lifecycle-scripts) geslaagd voor website
  en Studio. Lockbestanden reproduceerbaar.
- Playwright ontdekt 549 tests (zonder live auth/rapportage) en 12
  media-fallbacktests. Node .test.cjs-bestanden zijn uitgesloten van
  Playwright-discovery; de afzonderlijke node --test-opdrachten blijven.
- Live auth/rapportage-discovery vereist bestaande testcredentials;
  deze ontbreken lokaal.
- Playwright-browserdownload geblokkeerd; volledige browserregressie,
  live CMS-regressie, CI en productieacceptatie nog vereist.
- Geen automatische merge, databasewijzigingen of productievrijgave.
- Onderhoudsacties op de live rapportage pas sluiten na geverifieerde vrijgave.

## Onderhoudsbesluit 2 januari 2027 - TypeScript

- Basis gecontroleerd: GitHub main `f1e5d01bd0916f6c3c05c4748d55ed34dbdf1584`.
- TypeScript 6.0.3 bewust behouden bij beschikbare versie 7.1.2.
- Reden: de al uitgevoerde proef van 1 januari faalde in ESLint-tooling.
  De actuele lockfile bevat typescript-eslint 8.79.0, waarvan de
  reguliere TypeScript-peer range >=4.8.4 en <6.1.0 is.
- Herbeoordeling uiterlijk 31 maart 2027, of eerder bij gewijzigde
  versie-informatie, runtime, relevante gemeten toolingversies,
  beveiligingsbevindingen of ontbrekende/verouderde metingen.
- De regel is gebonden aan de beoordeelde Node.js 24-runtime en de
  gemeten versies van Sanity, de Studio ESLint-configuratie en ESLint.
  Dagelijkse beveiligingscontrole blijft ongewijzigd.
- Een wijziging in transitieve tooling zonder wijziging van de gemeten
  directe versies is niet afzonderlijk detecteerbaar via deze regel;
  beoordeel de lockfile bij nieuwe dependencywijzigingen.
- Bestaand bewijs: productie-CI 53201577538 en onderhoudsworkflow
  53266314086 geslaagd. Het nieuwe onderhoudsbesluit is pas actief
  op productie na afzonderlijke vrijgave en een volledige vervolgmeting.
- Geen wijziging aan package.json, lockfiles, database of autorisaties.
- Bron: https://typescript-eslint.com/users/dependency-versions/

## Concrete onderhoudstermijnen - 2 januari 2027

Status: lokale kandidaatimplementatie; nog niet vrijgegeven.

### Beoordelingstermijnen

| Prioriteit | Beoordelingstermijn |
|---|---|
| Groen | Regulier onderhoud |
| Geel | 30 dagen (720 uur) |
| Oranje | 7 dagen (168 uur) |
| Rood | 24 uur |
| Onbekend | Gegevens aanvullen |

De beoordelingstermijn is geen automatische opdracht
om software te installeren of te upgraden.

De gebruikersinterface toont de concrete uiterste
beoordelingsdatum en de resterende termijn.
Een verstreken termijn wordt expliciet weergegeven.

Datums worden weergegeven in de tijdzone Europe/Amsterdam.

### Behoud van beoordelingstermijnen

De kandidaatimplementatie hanteert de volgende regels:

- Een nieuwe actie krijgt een termijn vanaf de eerste signalering.
- Herhaalde metingen verlengen de termijn niet.
- Een gewijzigde pakketversie verlengt de termijn niet automatisch.
- Een gewijzigde prioriteit kan de bestaande termijn verkorten.
- Een opgelost en later teruggekeerd risico krijgt een nieuwe termijn.
- Historische termijnen worden gereconstrueerd uit de actiehistorie.
- Bij ontbrekende historie geldt een conservatieve terugval.
- Goedgekeurd uitstel gebruikt het bestaande review_after-veld.
- Kritieke en onbekende risico's mogen niet worden onderdrukt.
- Ontbrekende deadlines worden niet als bekende datum gepresenteerd.

### Specifieke onderhoudsbesluiten

Een specifieke beleidsdatum vervangt bij geel de
generieke beoordelingstermijn.

De bestaande beleidsbesluiten blijven van toepassing:

- dotenv: herbeoordeling uiterlijk 31 januari 2027.
- Sanity Studio en Vision: gezamenlijk uiterlijk 31 januari 2027.
- TypeScript: herbeoordeling uiterlijk 31 maart 2027.

Gewijzigde omstandigheden kunnen een eerdere beoordeling
noodzakelijk maken. Beveiligingsrisico's behouden voorrang.

### Databasewijziging

Kandidaatmigratie:

supabase/migrations/20270102090000_maintenance_deadlines.sql

Nieuwe velden:

- assessment_started_at
- assessment_due_at

De bestaande autorisatievoorzieningen blijven behouden.
Er wordt geen aanvullende infrastructuur geïntroduceerd.

### Verificatie en vrijgave

Lokaal uitgevoerd op 2 januari 2027:

- Regressietests: 73/73 geslaagd.
- Encodingtests: 3/3 geslaagd.
- Git diff-controle: geslaagd.

Nog verplicht voor integrale vrijgave:

- Transactionele PostgreSQL-validatie.
- Historische reconstructie en ontbrekende historie verifiëren.
- Behoud van deadlines bij herhaalde metingen verifiëren.
- Heropening, gewijzigde prioriteit en uitstel verifiëren.
- Autorisatieregressie tegen de gewijzigde database.
- Browserfixtures aanpassen aan de concrete deadlines.
- Browseracceptatie en integrale regressie.
- Gecontroleerde deployment en productiesmoketest.

De lokale Node-tests vormen geen bewijs van een
succesvol uitgevoerde PostgreSQL-migratie.

De migratie is nog niet uitgevoerd.
Er is geen productievrijgave verleend.
