# Fjällvärlden

## Bild och färg

En stuga, ett vattendrag och fjälltoppar återkommer på Hem, Varelser och Familjeranking. Texten ligger på den mörka vänstersidan. Bilden är dekorativ. Inga instruktioner eller statusvärden ingår i illustrationen.

| Period i Stockholm | Motiv | Primär knapp |
| --- | --- | --- |
| Mars till maj | Blommande träd, bäck och fåglar | #246644 |
| Juni till augusti | Grönska och blå himmel | #116854 |
| September till november | Gyllene gräs och röda löv | #903f27 |
| December till februari | Snö, måne och norrsken | #4542d5 |
| 18–26 december | Ljus i granen | #963346 |

`season.js` läser familjens kalender och väljer tema. `fjall.css` kopplar temat till ett motiv i `assets/fjall.svg`. Julmotivet följer appens befintliga jultema. Rankingen behåller sina ordinarie säsongsgränser.

## Hierarki och tillgänglighet

Den orange räven med grön halsduk är en guide på startsidan och i inloggningen. Spelarens egen följeslagare har en separat länk till Varelser. Använd rundade rubriker med Nunito som lokal reserv, systemtypsnitt för lästext och siffergrupper med jämn bredd för XP. Den blåvioletta färgen markerar interaktiva val. Huvudknappen följer årstiden och sjunker lätt vid tryck.

Administratören kan skapa en syssla från Hem eller Uppdrag. Visa förslagen först när namnfältet är tomt och behåll möjligheten att återanvända tidigare namn. Visa belöningen intill svårighetsgraden. Håll beskrivning och avancerad planering hopfällda tills de behövs.

- Håll nästa syssla och dess knapp före följeslagaren på mobil. Visa dem bredvid varandra på breda skärmar.
- Använd mörkblå text på vitt och vita rubriker på landskapet. Ge huvudknappen minst 48 pixlars höjd.
- Visa nivå och familjens framsteg med både siffror och namngivna mätare.
- Behåll synligt tangentbordsfokus. Respektera inställningen för minskad rörelse.
- Kontrollera 320, 390 och 1 280 pixlars bredd samt låsta och väntande sysslor vid ändringar.
