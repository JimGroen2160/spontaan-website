# Softwareonderhoud en beveiliging

## Beheerafspraken

- Dagelijkse controle van website- en Studio-dependencies.
- Geen automatische software-installaties of updates.
- Softwareversies zijn gebaseerd op de project-lockfiles.
- Administrator en contentmanager mogen rapportages lezen.
- Leden hebben geen toegang tot onderhoudsrapportages.
- Technisch onderhoud wordt buiten de rapportage uitgevoerd.
- Ontbrekende metingen worden niet als nul gepresenteerd.

## Openstaande beveiligingsmeldingen

Baseline 11 december 2026:

- Dependabot 112, 113 en 114.
- css-what 6.2.2, ernst medium.
- Eerste gecorrigeerde versie: 8.1.0.
- Reguliere audit-fix heeft de meldingen niet opgelost.
- Geen geforceerde overrides of ongecontroleerde downgrades.
- Werkelijke blootstelling vereist aanvullende beoordeling.

Herbeoordeling bij een compatibele upstream-correctie.

## Uitgesteld onderhoud

- Major-updates.
- Reguliere updates zonder concrete noodzaak.
- DMARC-configuratie.

## Automatisering

De dagelijkse workflow gebruikt een afzonderlijk
onderhoudstoken en de bestaande rapportage-public-key.

De workflow vereist geen service-role-key en schrijft
uitsluitend softwaremetingen via de daarvoor bestemde RPC.

Voor productieactivatie moet de databasemigratie worden
gevalideerd en het afzonderlijke onderhoudstoken worden ingericht.

Controleer de beschikbare GitHub Actions-quota.

De bestaande Lighthouse-rapportage blijft ongewijzigd.

## Acceptatie

Controleer uitsluitend de nieuwe onderhoudsfunctionaliteit,
server-side autorisaties, foutafhandeling en automatisering.
Eerder geaccepteerde handmatige tests worden niet herhaald.
