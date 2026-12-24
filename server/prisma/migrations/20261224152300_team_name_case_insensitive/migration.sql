-- Team names are unique per event regardless of letter case.
CREATE UNIQUE INDEX "Team_eventId_lower_name_key" ON "Team"("eventId", lower("name"));
