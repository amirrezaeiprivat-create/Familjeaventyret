# Supabase för Familjeäventyret

Supabase Free-projektet `Familjeäventyret` ligger i North EU (Stockholm). Projektets URL och endast dess publishable key finns i `../supabase-config.js`.

## Databas

`schema.sql` skapar tabeller, RLS, familjeinbjudningar, veckosysslor, tilldelningar, godkännandeflöde, serverstyrda XP/mynt och diamantkistor.

Om `schema.sql` redan har körts ska migrationsfilerna i `migrations/` köras i datumordning i Supabases SQL Editor. `20261117_family_limits_and_streak.sql` begränsar familjen till två aktiva administratörer, ger streak-framsteg vid godkännande och kontrollerar att varje veckosyssla är tilldelad innan veckan kan stängas. `20261118_chore_difficulty.sql` lägger till svårighetsgraderna Lätt, Mellan och Svår. `20261118_family_management.sql` lägger till säkra familjeåtgärder för att lämna, hantera roller, ta bort medlemmar och radera familjen. `20261118_creature_inventory.sql` skapar RLS-skyddad varelseförvaring och tabeller för aktiva krafteffekter. `20261119_server_chests.sql` flyttar kistköp, slumpning, myntbelöningar för dubbletter och förbannelseuppgifter till en idempotent databasfunktion.

## Nuvarande appkoppling

- E-postkonto, inloggning och e-postbekräftelse.
- Skapa en familj med ett eget namn eller gå med med en engångsinbjudan.
- Admininbjudningar och spelarinbjudningar.
- Spelare väljer en av 24 handritade avatarer under Min profil. Valet sparas på medlemskapet och visas i familjens ranking (`20261206194000_player_avatars.sql`).
- Medlemmar kan lämna familjen; admins kan ändra roller, ta bort medlemmar eller radera familjen. Serverfunktionerna skyddar den sista adminrollen och familjens åtkomst.
- Aktuell veckoplan skapas för administratörer när den saknas.
- Administratörer skapar sysslor och tilldelar dem till valda familjemedlemmar.
- Spelare skickar in tilldelade sysslor; admins godkänner eller nekar från kön.
- Sysselbanken låter admins redigera och ta bort återkommande uppgifter, ställa in vilodagar och ange hur många personer som behöver reservera innan en gemensam uppgift tilldelas.
- Belöningar delas ut i databasfunktionen efter godkännande. Klienten skriver inte XP eller mynt.
- Kistor debiterar mynt, drar varelser och skapar förbannelser i en enda servertransaktion. Dubbletter ger mynt enligt raritet.
- Varelseinventarium och tidsbegränsade krafteffekter har familjeisolerade tabeller; klienten kan läsa sin samling men kan inte själv lägga till eller ändra varelser och effekter.
- Appen lyssnar på Supabase Realtime när tabelländringar skickas ut.

Serverstyrd kistöppning och beständig varelseförvaring är inkopplade. Själva krafteffekterna och aktiveringen av dem byggs i nästa steg.

Använd appen via produktionsadressen eller en lokal HTTP-förhandsvisning. Auth-flöden fungerar inte tillförlitligt via `file://`.

Lägg aldrig en `service_role`- eller secret key i klientfilerna.


Migrationen `20261123110000_edit_current_weekly_chores.sql` lägger till säker redigering av öppna sysslor under Denna vecka. Kör den i SQL Editor om den inte redan är installerad.

## Automatisk veckostängning och kistavisering

Kör först `20261205090000_auto_close_weeks.sql` och därefter
`20261205090100_schedule_weekly_close.sql` som projektets PostgreSQL-administratör.
Den senare använder [Supabase Cron](https://supabase.com/docs/guides/cron).
Kontrollera att jobbet `familjeaventyret-close-weeks` är aktivt före frontenddistribution.

Skrivningar till veckan stoppas för nya inlämningar söndag 23.59 i
Europe/Stockholm. Serverjobbet stänger planen och kontrollerar väntande
belöningar varje minut. Tidigare veckor utan automatiskt stoppdatum
ändras inte. Sent administratörsgodkännande är tillåtet för inlämningar
före stoppet; en ofullständig eller nekad vecka ger ingen familjekista.
En veckobelöning skapar högst en kistkredit per aktiv familjemedlem.
Popupens kvittens är inte samma sak som att lösa in kistan.

## Sviter på inskickningsdagen

Efter migrationen `20261215161637_submission_day_streak.sql` räknas godkända veckosysslor på inskickningsdagen, svensk tid. Högst en dag per datum räknas. Sent godkännande kan knyta ihop dagar även om uppgifterna godkänns i omvänd ordning. Befintliga sviter och femdagarsmärken bevaras. Dagar från före bytet som täcks av det tidigare svitsaldot räknas inte om. XP och mynt delas fortfarande ut först när en administratör godkänner sysslan.

Kör migrationen separat i Supabase; en GitHub-push aktiverar inte serverregeln. Klienten fortsätter visa den gamla räknaren tills migrationen är installerad. Kör databastestet lokalt med `node tests/submission-day-streak-db.mjs` och PGlite.
