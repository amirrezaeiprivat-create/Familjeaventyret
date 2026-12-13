# Fjällvärlden

## Bild och färg

En stuga, ett vattendrag och fjälltoppar återkommer på Hem, Varelser och Familjeranking. Texten ligger på den mörka vänstersidan. Bilden är dekorativ. Inga instruktioner eller statusvärden ingår i illustrationen.

| Period i Stockholm | Motiv | Primär knapp |
| --- | --- | --- |
| Mars till maj | Blommande träd, bäck och fåglar | #246644 |
| Juni till augusti | Grönska och blå himmel | #116854 |
| September till november | Gyllene gräs och röda löv | #903f27 |
| December till februari | Snö, måne och norrsken | #12645c |
| 18–26 december | Ljus i granen | #963346 |

`season.js` läser familjens kalender och väljer tema. `fjall.css` kopplar temat till ett motiv i `assets/fjall.svg`. Julmotivet följer appens befintliga jultema. Rankingen behåller sina ordinarie säsongsgränser.

## Hierarki och tillgänglighet

- Håll nästa syssla och dess knapp före följeslagaren på mobil. Visa dem bredvid varandra på breda skärmar.
- Använd mörkblå text på vitt och vita rubriker på landskapet. Ge huvudknappen minst 48 pixlars höjd.
- Visa nivå och familjens framsteg med både siffror och namngivna mätare.
- Behåll synligt tangentbordsfokus. Respektera inställningen för minskad rörelse.
- Kontrollera 320, 390 och 1 280 pixlars bredd samt låsta och väntande sysslor vid ändringar.
