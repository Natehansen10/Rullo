# The training plan

Jan 2, 2027. Nate asked for reasons a rider would pay for Rullo. Riders said the same thing: tell me what to ride today, and get me to my race. He was shown two looks and picked "The mountains".

- **Plan tab** (`#/training`): the whole season as a mountain range. A week is a ridge, a day is a peak, race day is the summit.
- **Setting it up** (`#/training/setup`): one sentence. What for, its name, the day, the race's road, and the time for each day of the week.
- **Home:** with nothing picked, the big ride is today's ride from the plan, and the panel shows this week. Picking anything else always wins.
- It works for any rider: a long race, a half distance race, a short hard race, or 8 weeks of fitness that end in a test.

## What is saved

Only the answers, in `ww.plan` (a per-rider key in `RIDER_KEYS`, synced and backed up through `SETTING_KEYS`). The days are worked out each time by `buildPlan` in `src/lib/trainingPlan.ts` from the answers, the workouts in the app and the saved rides. So a ride on any device ticks its day, and a better rule reaches every plan at once. Changing the free days counts from today: days gone by keep theirs.

## The rules

1. Count back from race day: base, build, race pace, and a 2 week taper. Up to 52 weeks.
2. Every 4th week is lighter (60%).
3. Two hard days a week at most, never back to back. None in the last 3 days. Short openers the day before the race.
4. The longest free day is the long ride. In the race pace block it is ridden at race effort.
5. Rides over 2 hours are only for the long day of a long race (up to 4 hours) or a half distance race (up to 3), when that day has the time. Each is at most a third longer than the longest so far. A 4 hour ride waits until the base weeks are over, and never comes two weeks in a row.
6. Weeks start from what the rider rode in the last 4 weeks and grow about 8% a week, up to the time they have. No ride is longer than its day allows.
7. An FTP test in the first days when the FTP is a guess, then no more often than every 4 weeks, in lighter weeks.
8. A day is done when at least 60% of the planned time was ridden that day, whatever the workout. The plan is a guide.
9. A missed hard ride moves to a later easy day in the same week when one fits. Nothing else is made up later. After an empty week the next one eases in (70%).
10. Powers are shares of FTP, so a new FTP changes every ride ahead.

Long rides go on the race's own road when Rullo has it, each from where the last ride on that road stopped ("race miles 27 to 54"). The miles ahead are an estimate at 66% of FTP. A race name that shares a word with a road picks that road; the rider can change it.

## Where the rules come from

- Taper: two meta-analyses of endurance athletes found the most from about 2 weeks, with 41 to 60% less volume, and the same intensity and number of rides ([PubMed 17762369](https://pubmed.ncbi.nlm.nih.gov/17762369/), [PubMed 37163550](https://pubmed.ncbi.nlm.nih.gov/37163550/)).
- How to split easy and hard: no split is clearly best ([PMC11329428](https://pmc.ncbi.nlm.nih.gov/articles/PMC11329428/)), so the plan is mostly easy with up to two hard days.
- The 4 week rhythm, 8% growth and the 70% return are common coaching practice, not proven numbers.

## Limits

- It is a plan made by rules, not a coach. It does not know about illness, injury, or runs and swims.
- The longest workout in the app is 4 hours. Long rides outside still matter for a full distance race.
- It does not say how hard to ride the race itself. That is not started.
- A ride counts only when it is saved in Rullo.

## Checked

1,500 random plans were built and tested: no back to back hard days, no ride longer than its day, no free day left empty, nothing hard in the last 3 days, exactly one race day. The pages were used with `?fake=1`. Not checked: the Kickr, a real phone, Safari, Firefox.

## Undo

Revert the pull request. A saved plan stays in `ww.plan`, which nothing else reads.
