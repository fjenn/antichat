/**
 * Requests written after the engine was tuned, with strict checks, to see how
 * it does on what it was not fixed for. Run once before fixing anything:
 * ANTICHAT_DOCS_SET=fresh. Once a failure here is fixed, it is no longer fresh.
 */
import type {Made, Request} from './requests';

type Check = string | RegExp;
const holds = (text: string, part: Check) =>
  typeof part === 'string' ? text.includes(part) : part.test(text);

/** Exactly this file changed; it has all of `yes` and none of `no`. */
const now =
  (name: string, yes: Check[], no: Check[] = []) =>
  (made: Made): string | null => {
    if (made.touched.join() !== name) {
      return `expected ${name}, got ${made.touched.join(', ') || 'nothing'}`;
    }
    const text = made.text[name] ?? '';
    const lost = yes.find(part => !holds(text, part));
    const left = no.find(part => holds(text, part));
    return lost
      ? `lacks ${lost}: ${text.slice(0, 900)}`
      : left
        ? `still has ${left}: ${text.slice(0, 900)}`
        : null;
  };
const untouched = (made: Made): string | null =>
  made.touched.length ? `touched ${made.touched.join(', ')}` : null;
const says =
  (...parts: RegExp[]) =>
  (made: Made): string | null =>
    untouched(made) ??
    (parts.every(part => part.test(made.answer))
      ? null
      : `answer: ${made.answer.slice(0, 300)}`);

/** Real sentences, so wording and facts can be checked. */
export const TEXTS: Record<string, string> = {
  'agreement.docx': `# Room rental agreement

## Rent

The tenant pays 650 euros a month. The rent is due on the fifth day of every month. If the payment is late, the landlord may charge a fee of 25 euros.

## Pets

Pets are only allowed with written permission from the landlord.

## Guests

Guests may stay for up to seven nights in a row. Longer visits have to be agreed with the landlord in advance.

## Contact

Questions go to Marta Ruiz, +34 600 111 222.`,
  'minutes.docx': `# Team meeting 12 May

## Decisions

- The shop opens on Sundays from June.
- Karim orders the new sign.

## Open points

- Find a cleaner for the weekend.
- Compare two card machines.

## Next meeting

We meet again on 26 May at 10:00 in the back office.`,
  'offer.docx': `# Offer for the garden of the Meyer family

## Work

We remove the old hedge, level the ground and lay 40 square metres of lawn.

## Price

The work costs 2,400 euros including materials. Half is paid before we start.

## Timing

We start on 3 April and need four days. Rain can move the dates.

## Guarantee

The lawn is guaranteed for one year if it is watered every evening.

Jonas Weber
Weber Gardens`,
  'recipe.docx': `# Lentil soup

Serves 4 people.

## Ingredients

- 300 g red lentils
- 2 carrots
- 1 onion
- 1 litre vegetable stock

## Steps

Chop the carrots and the onion. Fry them for five minutes.

Add the lentils and the stock. Cook for 20 minutes.

## Tips

Lemon juice makes it fresher. The soup keeps for three days in the fridge.`,
  'invite.docx': `# Summer party

Dear neighbours,

We invite you to our summer party on Saturday 12 July at 16:00 in the courtyard.

Please bring a salad or a cake. Drinks are provided.

If it rains, we meet in the garage.

Let us know by 5 July if you are coming: 0455 12 34 56.

Best wishes,

Els and Tom`,
  'letter.docx': `# Complaint about order 48213

Dear Sir or Madam,

On 4 November I ordered a desk lamp for 89 euros. It arrived on 11 November with a broken switch.

I called your service line twice, on 12 and 15 November. Nobody called me back.

I ask you to send a new lamp or to refund the full price by 1 December.

Kind regards,

Miriam Okafor

Lindenstraat 14, Ghent`,
  'jobad.docx': `# Barista wanted

Cafe Morning Light is looking for a barista from 1 February.

## Your tasks

- Make coffee
- Serve guests
- Close the till

## We offer

14.50 euros per hour, free lunch and 25 days of holiday.

## How to apply

Send your CV to jobs@morninglight.example before 10 January.`,
  'cv.docx': `# Priya Nair

Nurse in Porto, priya.nair@mail.example

## Profile

Nurse with eight years of experience in emergency care. I stay calm when it gets busy and I like to train new colleagues.

## Work

- Hospital Santa Clara, emergency nurse, 2019 to 2026
- Clinic Boavista, ward nurse, 2016 to 2019

## Education

- Degree in nursing, University of Porto, 2016

## Languages

English, Portuguese and Hindi`,
  'rules.docx': `# Rules of the rowing club

## Boats

Every boat is washed after use. Damage is written in the red book on the same day.

## Fees

Members pay 120 euros a year. Students pay half.

## Opening hours

The boathouse is open from 8:00 to 20:00, and on Sundays from 9:00 to 13:00.

## Keys

Lost keys cost 45 euros. Keys are given out by Henrik.`,
  'guests.xlsx': `| Name | Group | Coming | Children |
| --- | --- | --- | --- |
| Amara | family | yes | 2 |
| Bo | work | no | 0 |
| Chiara | family | yes | 1 |
| Dmitri | friends | maybe | 0 |
| Esra | work | yes | 3 |
| Felix | friends | no | 0 |`,
  'hours.xlsx': `| Day | Client | Hours | Rate |
| --- | --- | --- | --- |
| 3 March | Bakery Lund | 4 | 55 |
| 4 March | Museum | 7.5 | 60 |
| 5 March | Bakery Lund | 3 | 55 |
| 9 March | School | 6 | 48 |
| 11 March | Museum | 5 | 60 |`,
  'news.docx': `# Newsletter of the Maple Street garden

## This month

The tomatoes are ready. Come and pick them on Wednesday evening from 18:00.

## Work day

We repair the fence on Saturday 14 June. Bring gloves and a hammer. Lunch is free for helpers.

## Money

We have 412 euros left. The new water tank costs 290 euros.

## People

Welcome to our new members Tariq and Ingrid.

See you in the garden,

Rosa`,
  'course.docx': `# Photography for beginners

Teacher: Mateo Silva

## What you learn

- Light and shadow
- Portraits
- Editing on your phone

## Dates

Six lessons on Tuesdays, from 7 October to 11 November, 19:00 to 21:00.

## Price

The course costs 180 euros. A camera is not included.

## Sign up

Write to mateo@lightroom.example before 1 October.`,
  'menu.xlsx': `| Dish | Type | Price | Vegan |
| --- | --- | --- | --- |
| Tomato soup | starter | 6.5 | yes |
| Goat cheese salad | starter | 9 | no |
| Mushroom risotto | main | 14.5 | no |
| Grilled trout | main | 18 | no |
| Chickpea curry | main | 13 | yes |
| Lemon tart | dessert | 7 | no |`,
  'loans.xlsx': `| Book | Borrower | Due | Returned |
| --- | --- | --- | --- |
| Dune | Nadia | 3 May | yes |
| Emma | Oscar | 9 May | no |
| Ulysses | Nadia | 17 May | no |
| Beloved | Petra | 21 May | no |`,
  'pitch2.pptx': `# Bike repair at your door

## The problem

- Shops are far away
- Repairs take a week

## Our offer

- We come to you
- Fixed price of 35 euros

## Team

- Lena, mechanic
- Omar, planning`,
  'trip.pptx': `# School trip to Bruges

## Getting there

- Train at 8:12
- Meet at the north entrance

## Programme

- Boat tour
- Lunch in the park
- Chocolate museum

## Bring along

- Raincoat
- 10 euros`,
  'house.docx': `# House rules for the holiday flat

## Arrival

You can check in from 15:00. The key is in the box next to the blue door, and the code is 4471.

## Heating

Please turn the heating down to 16 degrees when you go out.

## Rubbish

- Paper goes out on Monday.
- Glass goes to the container by the church.

## Departure

Check out before 11:00. Leave the key on the kitchen table. Late departure costs 30 euros.

Enjoy your stay,
Helena Brandt`,
  'cover.docx': `# Application for the job of librarian

Dear Mr Dupont,

I have worked in the town library for six years. I run the reading club on Thursdays and I teach children how to find books.

Before that I sold books in a small shop in Namur. I learned to listen to people there.

I can start on 1 September. You can reach me at 0478 55 66 77.

Kind regards,
Amira Haddad`,
  'stock.xlsx': `| Item | Shelf | Pieces | Cost |
| --- | --- | --- | --- |
| Candles | A1 | 40 | 2.5 |
| Soap | A2 | 15 | 4 |
| Mugs | B1 | 22 | 7 |
| Tea towels | B2 | 9 | 6 |
| Postcards | C1 | 120 | 1 |`,
  'team.xlsx': `| Player | Position | Goals | Paid |
| --- | --- | --- | --- |
| Sven | keeper | 0 | yes |
| Malik | defender | 2 | no |
| Joris | striker | 11 | yes |
| Dario | striker | 8 | no |
| Wim | defender | 1 | yes |`,
  'talk.pptx': `# Keeping bees in the city

## Why bees

- They pollinate gardens
- Honey from your own roof

## What you need

- A hive for 180 euros
- A suit and gloves
- Two hours a week

## Mistakes

- Opening the hive in the rain
- Harvesting too early

## Questions

- Ask Petra after the talk
- Club meets every first Monday`,
  'contract.docx': `# Cleaning contract

## Work

The cleaner comes every Tuesday from 9:00 to 12:00 and cleans the office, the kitchen and two bathrooms.

## Pay

The client pays 22 euros an hour. Invoices are sent on the last day of the month and are paid within 14 days.

## Keys

The cleaner gets one key. A lost key costs 60 euros.

## End

Both sides can end this contract with one month's notice.

Signed in Leuven,
Olga Petrova`,
  'class.docx': `# Parents evening

Dear parents,

We would like to meet you on Wednesday 8 October at 19:30 in the gym. The evening lasts about an hour.

We will talk about:

- The new reading corner
- The swimming lessons
- The school fair

Please tell us by 1 October if you can come.

Mrs Janssens`,
  'budget.xlsx': `| Category | Planned | Spent |
| --- | --- | --- |
| Venue | 800 | 800 |
| Food | 600 | 450 |
| Music | 300 | 350 |
| Flowers | 150 | 90 |`,
  'plants.xlsx': `| Plant | Room | Water | Last watered |
| --- | --- | --- | --- |
| Fern | bathroom | twice a week | Monday |
| Cactus | office | once a month | 2 May |
| Orchid | kitchen | once a week | Sunday |
| Ivy | hall | twice a week | Monday |`,
  'update.pptx': `# Project update

## Done

- New website is live
- 40 customers moved

## This month

- Train the support team
- Fix the invoice page

## Risks

- Holiday season
- Only one designer`,
  'recipe9.docx': `# Grandma's apple pie

## Ingredients

- 6 apples
- 200 grams of butter
- 300 grams of flour
- 2 eggs

## Method

Peel the apples and cut them into slices. Mix the butter, the flour and the eggs into a dough.

Bake the pie for 45 minutes at 180 degrees. Let it cool before you cut it.

## Note

This recipe is enough for 8 people.`,
  'warning.docx': `# Notice to all residents

The lift will be out of service from 3 to 7 November. Please use the stairs at the back of the building.

## Parcels

Parcels can be left with Mr Aydin on the ground floor.

## Help

If you cannot use the stairs, call the office on 02 555 12 12. We will find a solution.

The building manager,
Lucia Romano`,
  'guests9.xlsx': `| Guest | Table | Meal | Confirmed |
| --- | --- | --- | --- |
| Anouk | 1 | fish | yes |
| Pieter | 1 | meat | no |
| Samira | 2 | vegetarian | yes |
| Hugo | 3 | meat | no |
| Elif | 2 | fish | yes |`,
  'sales9.xlsx': `| Month | Bikes | Helmets | Revenue |
| --- | --- | --- | --- |
| January | 12 | 30 | 7200 |
| February | 9 | 22 | 5400 |
| March | 21 | 41 | 12600 |
| April | 18 | 35 | 10800 |`,
  'course9.pptx': `# First aid for beginners

## Programme

- Burns and cuts
- Choking
- Lunch at 12:30

## Practical

- Room 14 on the second floor
- Wear trousers

## Teachers

- Nora Lind, nurse
- Emil Costa, firefighter`,
  'handbook10.docx': `# Welcome to the bakery

## Opening hours

We open at 7:00 and close at 18:00. On Sundays we close at 13:00.

## Your shift

Be here 10 minutes early. Put your apron on and wash your hands.

- Phones stay in the locker
- Tie long hair back

## Breaks

You have a break of 20 minutes after four hours. You may eat one free sandwich.

## Sick

Call Dieter before 6:00 on 0475 20 30 40.`,
  'thanks10.docx': `# Thank you for your donation

Dear Mr and Mrs Baker,

Thank you for your gift of 250 euros to the animal shelter. With this money we bought food for 30 dogs and new beds for the cats.

We have an open day on Saturday 12 April from 10:00 to 16:00. You are very welcome.

With kind regards,
Ines Marques
Shelter de Poort`,
  'chores10.xlsx': `| Chore | Who | Day | Minutes |
| --- | --- | --- | --- |
| Dishes | Leo | Monday | 20 |
| Vacuum | Mia | Tuesday | 45 |
| Laundry | Leo | Friday | 60 |
| Bathroom | Papa | Saturday | 40 |
| Groceries | Mama | Saturday | 75 |`,
  'cars10.xlsx': `| Car | Year | Kilometres | Price |
| --- | --- | --- | --- |
| Golf | 2018 | 82000 | 14500 |
| Corsa | 2020 | 41000 | 12900 |
| Yaris | 2016 | 120000 | 8700 |
| Fiesta | 2019 | 66000 | 11800 |`,
  'pitch10.pptx': `# A library of tools

## Idea

- Borrow a drill instead of buying one
- Members pay 30 euros a year

## Where

- Old post office
- Open on Wednesday and Saturday

## We need

- Two volunteers
- 4000 euros to start`,
  'lease11.docx': `# Room for rent

## The room

The room is 14 square metres and has a bed, a desk and a wardrobe. The kitchen is shared with two others.

## Cost

The rent is 480 euros a month. Water and electricity are included. The deposit is one month of rent.

## House rules

- No smoking inside
- Quiet after 22:00
- Guests may stay for two nights

## Contact

Write to Jonas Weber at jonas@example.org.`,
  'report11.docx': `# Report of the school trip

On 14 May we went to the zoo with 46 pupils and 5 teachers. We left at 8:30 and were back at 17:00.

## What went well

The guide was very good and the children asked many questions. The weather was fine.

## What went wrong

One bus was 40 minutes late. Two lunch boxes were left on the bus.

## Costs

The tickets were 552 euros and the buses 610 euros.

Written by Hana Suzuki`,
  'stock11.xlsx': `| Article | Shelf | In stock | Price |
| --- | --- | --- | --- |
| Candles | A1 | 120 | 4 |
| Vases | A2 | 35 | 18 |
| Frames | B1 | 60 | 12 |
| Lamps | B2 | 14 | 45 |
| Mirrors | C1 | 9 | 60 |`,
  'team11.xlsx': `| Player | Position | Goals | Paid |
| --- | --- | --- | --- |
| Noor | keeper | 0 | yes |
| Jasper | defender | 2 | no |
| Amira | forward | 11 | yes |
| Daan | midfield | 5 | no |
| Lotte | forward | 8 | yes |`,
  'launch11.pptx': `# Our new app

## Why

- People forget their medicine
- One in three pills is missed

## Plan

- Test with 40 patients in March
- Launch in June

## Cost

- Design 8000 euros
- Hosting 90 euros a month`,
  'invite12.docx': `# Summer party of the street

Dear neighbours,

On Saturday 5 July we have our street party. We start at 15:00 and stop at 23:00.

## Food

Everyone brings a dish for six people. Drinks are 2 euros each.

## Games

- Sack race
- Rope pulling

## Help

We need four people to build the tent on Friday evening. Tell Beatriz at number 17.

See you there,
Beatriz and Milan`,
  'manual12.docx': `# Coffee machine

## Start

Fill the tank with cold water. Press the green button and wait 2 minutes.

## Clean

Clean the machine every week. Use the white powder under the sink.

- Empty the tray
- Rinse the tank

## Problems

If the red light is on, the tank is empty. Call Ravi on 0485 33 22 11 if it does not work.`,
  'rent12.xlsx': `| Tool | Per day | In stock | Deposit |
| --- | --- | --- | --- |
| Drill | 8 | 6 | 50 |
| Ladder | 5 | 4 | 40 |
| Sander | 9 | 3 | 60 |
| Mower | 15 | 2 | 100 |`,
  'hours12.xlsx': `| Name | Monday | Tuesday | Rate |
| --- | --- | --- | --- |
| Aiko | 8 | 6 | 20 |
| Bruno | 4 | 8 | 18 |
| Celia | 7 | 7 | 22 |
| Dmitri | 8 | 0 | 19 |`,
  'plan12.pptx': `# Opening of the shop

## Before

- Paint the walls
- Order 200 bags

## The day

- Doors open at 10:00
- Free coffee
- Music by Elena

## After

- Thank the helpers`,
  'minutes13.docx': `# Minutes of the tenants meeting

Held on Thursday 9 October at 19:00 in the basement. Present were Farah, Kaspar, Lou and Mirela.

## Bikes

The hallway is full of bikes. Kaspar will ask the owner for a rack.

## Heating

The heating is too low at night. Farah will write a letter before 20 October.

## Garden

- New bench, 180 euros
- Cut the hedge in November

Next meeting: Thursday 13 November.`,
  'bio13.docx': `# About me

My name is Teodora Ilic and I am a photographer in Antwerp. I have worked for magazines since 2012.

## What I do

I take portraits and pictures of buildings. I also teach evening classes for 12 students.

## Prices

A portrait costs 140 euros. A day of work costs 650 euros.

## Contact

Send me a message at teodora@example.com or call 0468 10 20 30.`,
  'trip13.xlsx': `| Activity | Day | Cost | Booked |
| --- | --- | --- | --- |
| Kayak | Monday | 35 | yes |
| Museum | Tuesday | 18 | no |
| Cooking class | Wednesday | 60 | no |
| Boat trip | Friday | 45 | yes |`,
  'grades13.xlsx': `| Student | Maths | French | Absent |
| --- | --- | --- | --- |
| Ilyas | 14 | 11 | 2 |
| Fleur | 9 | 16 | 0 |
| Kenji | 17 | 13 | 1 |
| Marta | 12 | 12 | 5 |`,
  'safety13.pptx': `# Working safely

## At the start

- Wear a helmet
- Check the ladder

## Accidents

- Call 112
- Tell Goran right away

## Contact

- Goran Vidal, room 3`,
  'letter14.docx': `# Application for the job of librarian

Dear Ms Verbeke,

I read on your website that the library is looking for a new colleague. I have worked in a bookshop for six years and I know a lot about children's books.

## Experience

- Bookshop De Vos, 2019 to 2025
- Reading volunteer at school, 2017 to 2019

## Languages

I speak Dutch, English and some Polish.

I can start on 1 March. You can call me on 0473 55 66 77.

Yours sincerely,
Agata Nowak`,
  'policy14.docx': `# Working from home

## Who

Everyone can work from home two days a week. New colleagues start after three months.

## Times

You can be reached between 9:30 and 16:00. Meetings are on Tuesday in the office.

## Costs

The company pays 25 euros a month for internet. A chair costs at most 200 euros.

## Questions

Ask Pilar from the staff office.`,
  'bills14.xlsx': `| Bill | Month | Amount | Paid |
| --- | --- | --- | --- |
| Water | January | 42 | yes |
| Power | January | 118 | yes |
| Internet | January | 39 | no |
| Water | February | 45 | no |
| Power | February | 131 | no |`,
  'menu14.xlsx': `| Dish | Kind | Price | Sold |
| --- | --- | --- | --- |
| Onion soup | starter | 7 | 24 |
| Salmon | main | 21 | 18 |
| Risotto | main | 17 | 31 |
| Cheesecake | dessert | 8 | 27 |`,
  'lesson14.pptx': `# The water cycle

## What happens

- The sun warms the sea
- Water becomes clouds
- It rains

## Homework

- Read pages 12 to 15
- Draw the cycle

## Test

- On Friday 6 June
- Ten questions`,
  'lease15.docx': `# Rental agreement

Between Mrs Aydin (landlord) and Jonas Maes (tenant).

## Rent

The rent is 780 euros a month and is paid before the fifth of the month.

## Deposit

The tenant pays a deposit of 1560 euros. It is paid back within 30 days.

## Rules

- No smoking inside
- Quiet after 22:00
- Bins out on Monday

## End

The tenant gives two months' notice in writing.`,
  'recipe15.docx': `# Lentil soup

For 4 people, ready in 40 minutes.

## You need

- 300 g red lentils
- 2 carrots
- 1 onion
- 1 litre of stock

## How to make it

Cut the carrots and the onion. Fry them for 5 minutes. Add the lentils and the stock. Cook for 25 minutes.

Serve with bread.`,
  'hours15.xlsx': `| Employee | Week | Hours | Rate |
| --- | --- | --- | --- |
| Sofie | 10 | 38 | 20 |
| Amir | 10 | 24 | 22 |
| Sofie | 11 | 32 | 20 |
| Amir | 11 | 30 | 22 |`,
  'guests15.xlsx': `| Guest | Coming | Diet | Table |
| --- | --- | --- | --- |
| Lena | yes | none | 1 |
| Oskar | no | vegan | 2 |
| Priya | yes | vegetarian | 1 |
| Tom | yes | none | 3 |`,
  'plan15.pptx': `# New website

## Why

- The old site is slow
- Customers ask for it

## Steps

- Design in March
- Build in April
- Launch on 12 May

## Budget

- Design 4000 euros
- Build 9000 euros`,
};

const REST = ['650 euros', 'up to seven nights', 'Marta Ruiz, +34 600 111 222'];
const STOCK = ['| Kiln | 57 | 70.66 |', '| Trellis | 36 | 78.03 |'];

export const FRESH: Request[] = [
  {
    id: 'f-rent',
    kind: 'edit',
    files: ['agreement.docx'],
    say: ['the rent went up to 700 euros, fix that'],
    judge: now(
      'agreement.docx',
      ['700 euros', 'fee of 25 euros', 'fifth day', ...REST.slice(1)],
      ['650'],
    ),
  },
  {
    id: 'f-phone',
    kind: 'edit',
    files: ['agreement.docx'],
    say: ['Replace the phone number with +34 611 222 333'],
    judge: now(
      'agreement.docx',
      ['+34 611 222 333', 'Marta Ruiz', '650 euros'],
      ['600 111 222'],
    ),
  },
  {
    id: 'f-pets-gone',
    kind: 'edit',
    files: ['agreement.docx'],
    say: ['take out the part about pets'],
    judge: now('agreement.docx', ['## Guests', ...REST], [/pets/i]),
  },
  {
    id: 'f-guests-short',
    kind: 'edit',
    files: ['agreement.docx'],
    say: ['shorten the guests section'],
    judge: made =>
      now('agreement.docx', [
        'Guests',
        /seven|7/,
        '650 euros',
        'Pets are only allowed',
        'Marta Ruiz',
      ])(made) ??
      (/Guests\n+([^#]+)/.exec(made.text['agreement.docx'])![1].trim().length <
      100
        ? null
        : 'not shorter'),
  },
  {
    id: 'f-deposit',
    kind: 'edit',
    files: ['agreement.docx'],
    say: [
      'add a section Deposit after the rent section: The deposit is one month of rent.',
    ],
    judge: made =>
      now('agreement.docx', [
        'Deposit',
        'The deposit is one month of rent',
        ...REST,
        'Pets are only allowed',
      ])(made) ??
      (/fifth day[\s\S]*The deposit is one[\s\S]*Pets are only/.test(
        made.text['agreement.docx'],
      )
        ? null
        : 'wrong place'),
  },
  {
    id: 'f-translate',
    kind: 'edit',
    files: ['agreement.docx'],
    say: ['translate the whole document to Spanish'],
    judge: made => {
      const name = made.touched[0];
      const text = made.text[name] ?? '';
      return made.touched.length !== 1
        ? `touched ${made.touched.length}`
        : (['650', '25', 'Marta Ruiz', '600 111 222'].find(
            x => !text.includes(x),
          ) ??
            (/quinto|día 5|5 de cada|cinco/i.test(text)
              ? null
              : 'lost the fifth') ??
            (/inquilin|arrendatari/i.test(text) && !/The tenant pays/.test(text)
              ? null
              : 'not Spanish'));
    },
  },
  {
    id: 'f-done',
    kind: 'edit',
    files: ['minutes.docx'],
    say: ['remove the point about the cleaner'],
    judge: now(
      'minutes.docx',
      ['Compare two card machines', 'Karim orders', '26 May'],
      [/cleaner/i],
    ),
  },
  {
    id: 'f-move',
    kind: 'edit',
    files: ['minutes.docx'],
    say: ['the next meeting is on 2 June at 9:30, change it'],
    judge: now(
      'minutes.docx',
      ['2 June', '9:30', 'back office', 'Karim'],
      ['26 May', '10:00'],
    ),
  },
  {
    id: 'f-decision',
    kind: 'edit',
    files: ['minutes.docx'],
    say: ['add to the decisions: Ana does the summer schedule'],
    judge: made =>
      now('minutes.docx', [
        'Ana does the summer schedule',
        'Karim orders',
        'cleaner',
      ])(made) ??
      (/Karim orders[\s\S]*Ana does[\s\S]*Open points|Decisions[\s\S]*Ana does[\s\S]*Open points/.test(
        made.text['minutes.docx'],
      )
        ? null
        : 'wrong place'),
  },
  {
    id: 'f-de',
    kind: 'edit',
    files: ['minutes.docx'],
    say: ['Ändere Karim zu Leila'],
    judge: now(
      'minutes.docx',
      ['Leila orders the new sign', '26 May'],
      ['Karim'],
    ),
  },
  {
    id: 'f-price',
    kind: 'edit',
    files: ['inventory.xlsx'],
    say: ['bellows cost 35 now'],
    judge: now('inventory.xlsx', ['| Bellows | 25 | 35 |', ...STOCK]),
  },
  {
    id: 'f-row-gone',
    kind: 'edit',
    files: ['inventory.xlsx'],
    say: ['we no longer sell the kiln, delete it'],
    judge: now(
      'inventory.xlsx',
      ['| Ledger | 30 | 12.08 |', STOCK[1]],
      ['Kiln'],
    ),
  },
  {
    id: 'f-two-rows',
    kind: 'edit',
    files: ['inventory.xlsx'],
    say: [
      'add two items: Anchor, 3 pieces, 45 each and Net, 12 pieces, 8.50 each',
    ],
    judge: now('inventory.xlsx', [
      /\| Anchor \| 3 \| 45 \|/,
      /\| Net \| 12 \| 8\.50? \|/,
      ...STOCK,
    ]),
  },
  {
    id: 'f-discount',
    kind: 'edit',
    files: ['inventory.xlsx'],
    say: ['add a column "Sale price" that is 20% lower than the price'],
    judge: now('inventory.xlsx', [
      /Sale price/i,
      /\| 9\.66\d* \|/,
      /\| 56\.5\d* \|/,
      /\| 8\.34\d* \|/,
    ]),
  },
  {
    id: 'f-sold',
    kind: 'edit',
    files: ['inventory.xlsx'],
    say: ['we sold 6 trellis, update the quantity'],
    judge: now('inventory.xlsx', [/\| Trellis \| 30 \| 78\.03 \|/, STOCK[0]]),
  },
  {
    id: 'f-es-row',
    kind: 'edit',
    files: ['inventory.xlsx'],
    say: ['cambia la cantidad de Mortar a 11'],
    judge: now('inventory.xlsx', ['| Mortar | 11 | 22.49 |', ...STOCK]),
  },
  {
    id: 'f-budget-diff',
    kind: 'edit',
    files: ['budget.xlsx'],
    say: ['add a column Difference with actual minus planned'],
    judge: now('budget.xlsx', [
      'Difference',
      /\| Jan \| Rent \| 861 \| 947 \| 86 \|/,
      /\| Dec \| Tools \| 2733 \| 2165 \| -568 \|/,
    ]),
  },
  {
    id: 'f-budget-cell',
    kind: 'edit',
    files: ['budget.xlsx'],
    say: ['actual rent in april was 900'],
    judge: now('budget.xlsx', [
      '| Apr | Rent | 602 | 900 |',
      '| Jan | Rent | 861 | 947 |',
    ]),
  },
  {
    id: 'f-ask-sum',
    kind: 'ask',
    files: ['budget.xlsx'],
    say: ['how much did we actually spend on food?'],
    judge: says(/11[,. ]?734/),
  },
  {
    id: 'f-ask-over',
    kind: 'ask',
    files: ['budget.xlsx'],
    say: ['which month went over plan the most?'],
    judge: says(/feb/i),
  },
  {
    id: 'f-slide-title',
    kind: 'edit',
    files: ['roadmap.pptx'],
    say: ['rename the slide Now to In progress'],
    judge: now(
      'roadmap.pptx',
      ['## In progress', 'Ferry trial', 'Dredging'],
      ['## Now'],
    ),
  },
  {
    id: 'f-slide-point',
    kind: 'edit',
    files: ['roadmap.pptx'],
    say: ['ticketing is finished, move it to the Done slide'],
    judge: made =>
      now('roadmap.pptx', ['Ferry trial', 'Dredging'])(made) ??
      (/## Done[\s\S]*Ticketing[\s\S]*## Now(?![\s\S]*Ticketing)/.test(
        made.text['roadmap.pptx'],
      )
        ? null
        : `not moved: ${made.text['roadmap.pptx']}`),
  },
  {
    id: 'f-slide-new',
    kind: 'edit',
    files: ['roadmap.pptx'],
    say: ['add a slide called Next with the points Night ferry and New pier'],
    judge: now('roadmap.pptx', [
      /## Next[\s\S]*Night ferry[\s\S]*New pier/,
      'Dredging',
      'Ticketing',
    ]),
  },
  {
    id: 'f-follow',
    kind: 'edit',
    files: ['agreement.docx'],
    say: ['change the late fee to 40 euros', 'and the rent to 720'],
    judge: now(
      'agreement.docx',
      ['40 euros', '720', 'fifth day'],
      ['650', '25 euros'],
    ),
  },
  {
    id: 'f-nothing',
    kind: 'none',
    files: ['agreement.docx'],
    say: ['change the parking fee to 50 euros'],
    judge: untouched,
  },
  {
    id: 'f-just-ask',
    kind: 'ask',
    files: ['agreement.docx'],
    say: ['can my sister stay for two weeks?'],
    judge: says(/seven|7/i),
  },
  {
    id: 'f-rotate',
    kind: 'pdf',
    files: ['lease.pdf'],
    say: ['page 2 is sideways, turn it'],
    judge: made =>
      made.touched.length === 1 &&
      /lease/.test(made.touched[0]) &&
      made.pages[made.touched[0]] === 3
        ? null
        : `touched ${made.touched} pages ${JSON.stringify(made.pages)}`,
  },
  {
    id: 'f-drop-page',
    kind: 'pdf',
    files: ['lease.pdf'],
    say: ['delete the last page'],
    judge: made =>
      made.touched.length === 1 && made.pages[made.touched[0]] === 2
        ? null
        : `touched ${made.touched} pages ${JSON.stringify(made.pages)}`,
  },
  {
    id: 'f-to-excel',
    kind: 'convert',
    files: ['minutes.docx'],
    say: ['make me a pdf of this'],
    judge: made =>
      made.touched.length === 1 &&
      /\.pdf$/.test(made.touched[0]) &&
      /card machines/.test(made.text[made.touched[0]]) &&
      /26 May/.test(made.text[made.touched[0]])
        ? null
        : `touched ${made.touched}`,
  },
  {
    id: 'f-list',
    kind: 'create',
    say: [
      'Make an Excel sheet of my costs: rent 900, food 310, bus 45.50, with a total',
    ],
    judge: made => {
      const text = made.text[made.touched[0]] ?? '';
      return made.touched.length === 1 &&
        /\.xlsx$/.test(made.touched[0]) &&
        ['900', '310', '45.5', '1255.5'].every(x =>
          text.replace(/,/g, '').includes(x),
        )
        ? null
        : `touched ${made.touched}: ${text.slice(0, 300)}`;
    },
  },
];

/** A second set, written before the results of the first fixes were known. */
export const FRESH2: Request[] = [
  {
    id: 'g-price',
    kind: 'edit',
    files: ['offer.docx'],
    say: ['make the price 2,650 euros'],
    judge: now(
      'offer.docx',
      ['2,650 euros', 'including materials', 'Half is paid', '3 April'],
      ['2,400'],
    ),
  },
  {
    id: 'g-name',
    kind: 'edit',
    files: ['offer.docx'],
    say: ['its the Maier family not Meyer'],
    judge: now('offer.docx', ['Maier family', '2,400 euros'], ['Meyer']),
  },
  {
    id: 'g-guarantee',
    kind: 'edit',
    files: ['offer.docx'],
    say: ['we dont give a guarantee anymore, remove that section'],
    judge: now(
      'offer.docx',
      ['2,400 euros', 'four days', 'Jonas Weber'],
      [/guarantee/i],
    ),
  },
  {
    id: 'g-start',
    kind: 'edit',
    files: ['offer.docx'],
    say: ['we can only start on 10 April and it takes 5 days'],
    judge: now(
      'offer.docx',
      ['10 April', /5 days|five days/, 'Rain can move'],
      ['3 April', 'four days'],
    ),
  },
  {
    id: 'g-sentence',
    kind: 'edit',
    files: ['offer.docx'],
    say: ['add to the price section that travel costs are 80 euros extra'],
    judge: made =>
      now('offer.docx', [
        /travel[^.]*80 euros|80 euros[^.]*travel/i,
        '2,400 euros',
        'Half is paid',
      ])(made) ??
      (/Price[\s\S]*80 euros[\s\S]*Timing/.test(made.text['offer.docx'])
        ? null
        : 'wrong place'),
  },
  {
    id: 'g-polite',
    kind: 'edit',
    files: ['offer.docx'],
    say: ['rewrite the timing part so it sounds friendlier'],
    judge: now(
      'offer.docx',
      [
        '3 April',
        /four days|4 days/,
        '2,400 euros',
        'Jonas Weber',
        'watered every evening',
      ],
      ['We start on 3 April and need four days. Rain can move the dates.'],
    ),
  },
  {
    id: 'g-intro',
    kind: 'edit',
    files: ['offer.docx'],
    say: [
      'put "Thank you for your request." at the beginning, under the title',
    ],
    judge: made =>
      now('offer.docx', ['Thank you for your request.', '2,400 euros'])(made) ??
      (/Meyer family[\s\S]*Thank you for your request\.[\s\S]*We remove/.test(
        made.text['offer.docx'],
      )
        ? null
        : 'wrong place'),
  },
  {
    id: 'g-fr',
    kind: 'edit',
    files: ['offer.docx'],
    say: ['remplace Jonas par Lukas'],
    judge: now('offer.docx', ['Lukas Weber', '2,400'], ['Jonas']),
  },
  {
    id: 'g-missing',
    kind: 'none',
    files: ['offer.docx'],
    say: ['delete the paragraph about the swimming pool'],
    judge: untouched,
  },
  {
    id: 'g-ask',
    kind: 'ask',
    files: ['offer.docx'],
    say: ['how much do they have to pay up front?'],
    judge: says(/1[,. ]?200|half/i),
  },
  {
    id: 'g-ask2',
    kind: 'ask',
    files: ['offer.docx'],
    say: ['what happens if it rains'],
    judge: says(/date|move|delay|shift|later/i),
  },
  {
    id: 'g-minutes-add',
    kind: 'edit',
    files: ['minutes.docx'],
    say: ['new open point: order coffee cups'],
    judge: made =>
      now('minutes.docx', [/order coffee cups/i, 'cleaner', 'card machines'])(
        made,
      ) ??
      (/Open points[\s\S]*coffee cups[\s\S]*Next meeting/i.test(
        made.text['minutes.docx'],
      )
        ? null
        : 'wrong place'),
  },
  {
    id: 'g-minutes-edit',
    kind: 'edit',
    files: ['minutes.docx'],
    say: ['sundays is wrong, should be saturdays'],
    judge: now(
      'minutes.docx',
      [/opens on Saturdays from June/i, 'Karim'],
      [/sundays/i],
    ),
  },
  {
    id: 'g-sheet-two',
    kind: 'edit',
    files: ['inventory.xlsx'],
    say: ['lantern is now 62 and almanac 11.50'],
    judge: now('inventory.xlsx', [
      '| Lantern | 1 | 62 |',
      /\| Almanac \| 23 \| 11\.50? \|/,
      ...STOCK,
    ]),
  },
  {
    id: 'g-sheet-plus',
    kind: 'edit',
    files: ['inventory.xlsx'],
    say: ['10 more ledgers came in'],
    judge: now('inventory.xlsx', ['| Ledger | 40 | 12.08 |', ...STOCK]),
  },
  {
    id: 'g-sheet-value',
    kind: 'edit',
    files: ['inventory.xlsx'],
    say: ['add a column with the stock value, quantity times price'],
    judge: now('inventory.xlsx', [
      /\| Ledger \| 30 \| 12\.08 \| 362\.4/,
      /\| Almanac \| 23 \| 10\.43 \| 239\.89/,
    ]),
  },
  {
    id: 'g-sheet-vat',
    kind: 'edit',
    files: ['inventory.xlsx'],
    say: ['add a column with the price including 21% VAT'],
    judge: now('inventory.xlsx', [
      /\| Ledger \| 30 \| 12\.08 \| 14\.6/,
      /\| Almanac \| 23 \| 10\.43 \| 12\.6/,
    ]),
  },
  {
    id: 'g-sheet-header',
    kind: 'edit',
    files: ['inventory.xlsx'],
    say: ['call the quantity column Stock'],
    judge: now('inventory.xlsx', [/\| item \| Stock \| price \|/i, ...STOCK]),
  },
  {
    id: 'g-sheet-none',
    kind: 'none',
    files: ['inventory.xlsx'],
    say: ['remove the candle from the list'],
    judge: untouched,
  },
  {
    id: 'g-sheet-ask',
    kind: 'ask',
    files: ['inventory.xlsx'],
    say: ['what is all the stock worth together?'],
    judge: says(/8[,. ]?429/),
  },
  {
    id: 'g-budget-ask',
    kind: 'ask',
    files: ['budget.xlsx'],
    say: ['average planned rent?'],
    judge: says(/942[.,]75|943/),
  },
  {
    id: 'g-budget-row',
    kind: 'edit',
    files: ['budget.xlsx'],
    say: ['travel in march was planned at 2000 not 2162'],
    judge: now('budget.xlsx', [
      '| Mar | Travel | 2000 | 1540 |',
      '| Feb | Food | 531 | 2929 |',
    ]),
  },
  {
    id: 'g-deck-fix',
    kind: 'edit',
    files: ['roadmap.pptx'],
    say: ['Signage should be Signposts'],
    judge: now(
      'roadmap.pptx',
      ['Signposts', 'Dredging', 'Ferry trial'],
      ['Signage'],
    ),
  },
  {
    id: 'g-deck-add',
    kind: 'edit',
    files: ['roadmap.pptx'],
    say: ['add Bike racks to the Now slide'],
    judge: now('roadmap.pptx', [
      /## Now[\s\S]*Bike racks/,
      'Ferry trial',
      'Ticketing',
    ]),
  },
  {
    id: 'g-deck-drop',
    kind: 'edit',
    files: ['roadmap.pptx'],
    say: ['get rid of the Done slide'],
    judge: now(
      'roadmap.pptx',
      ['Ferry trial', 'Spring review'],
      ['## Done', 'Dredging'],
    ),
  },
  {
    id: 'g-deck-point',
    kind: 'edit',
    files: ['roadmap.pptx'],
    say: ['take the ferry trial off'],
    judge: now(
      'roadmap.pptx',
      ['Ticketing', '## Now', 'Dredging'],
      ['Ferry trial'],
    ),
  },
  {
    id: 'g-pdf-split',
    kind: 'pdf',
    files: ['lease.pdf'],
    say: ['I only need the page about the deposit'],
    judge: made =>
      made.touched.length === 1 &&
      made.pages[made.touched[0]] === 1 &&
      /1,800|kept page 2 /.test(made.text[made.touched[0]])
        ? null
        : `touched ${made.touched} pages ${JSON.stringify(made.pages)}`,
  },
  {
    id: 'g-pdf-ask',
    kind: 'ask',
    files: ['lease.pdf'],
    say: ['can I have a dog?'],
    judge: says(/cat/i),
  },
  {
    id: 'g-word-from-pdf',
    kind: 'convert',
    files: ['lease.pdf'],
    say: ['I need this as a Word file'],
    judge: made =>
      made.touched.length === 1 &&
      /\.docx$/.test(made.touched[0]) &&
      /1,800/.test(made.text[made.touched[0]]) &&
      /one cat/.test(made.text[made.touched[0]])
        ? null
        : `touched ${made.touched}`,
  },
  {
    id: 'g-follow',
    kind: 'edit',
    files: ['inventory.xlsx'],
    say: ['set the kiln to 50 pieces', 'no, 55'],
    judge: now('inventory.xlsx', [
      '| Kiln | 55 | 70.66 |',
      '| Ledger | 30 | 12.08 |',
    ]),
  },
];

/** A third set, written before any result of the second round was seen. */
export const FRESH3: Request[] = [
  {
    id: 'h-date',
    kind: 'edit',
    files: ['invite.docx'],
    say: ['the party is moved to 19 July, same time'],
    judge: now(
      'invite.docx',
      ['19 July at 16:00', '5 July', 'courtyard', 'Els and Tom'],
      ['12 July'],
    ),
  },
  {
    id: 'h-time',
    kind: 'edit',
    files: ['invite.docx'],
    say: ['start an hour earlier'],
    judge: now(
      'invite.docx',
      [/15:00|3 ?pm/i, '12 July', 'courtyard'],
      ['16:00'],
    ),
  },
  {
    id: 'h-signed',
    kind: 'edit',
    files: ['invite.docx'],
    say: ['sign it with Els, Tom and Noor'],
    judge: now(
      'invite.docx',
      [/Els, Tom and Noor/, 'Best wishes', '12 July', 'garage'],
      ['Els and Tom'],
    ),
  },
  {
    id: 'h-rain',
    kind: 'edit',
    files: ['invite.docx'],
    say: ['leave out the bit about the rain'],
    judge: now(
      'invite.docx',
      ['12 July', 'salad or a cake', 'Els and Tom'],
      [/rains/i, 'garage'],
    ),
  },
  {
    id: 'h-add',
    kind: 'edit',
    files: ['invite.docx'],
    say: ['mention that there is a bouncy castle for the kids'],
    judge: now('invite.docx', [
      /bouncy castle/i,
      '12 July at 16:00',
      '0455 12 34 56',
      'Els and Tom',
      'garage',
    ]),
  },
  {
    id: 'h-formal',
    kind: 'edit',
    files: ['invite.docx'],
    say: ['make the whole invitation more formal'],
    judge: now(
      'invite.docx',
      [
        /12 July|July 12/,
        /16:00|4 ?pm/i,
        '0455 12 34 56',
        /Els (?:and|&) Tom/,
        'courtyard',
        'garage',
      ],
      ['Please bring a salad or a cake. Drinks are provided.'],
    ),
  },
  {
    id: 'h-nl',
    kind: 'edit',
    files: ['invite.docx'],
    say: ['vertaal de uitnodiging naar het Nederlands'],
    judge: made => {
      const t = made.text[made.touched[0]] ?? '';
      return made.touched.length === 1 &&
        /12 juli/i.test(t) &&
        /0455 12 34 56/.test(t) &&
        /Els en Tom/.test(t) &&
        /buren/i.test(t) &&
        !/Dear neighbours/.test(t)
        ? null
        : `touched ${made.touched}: ${t.slice(0, 500)}`;
    },
  },
  {
    id: 'h-onion',
    kind: 'edit',
    files: ['recipe.docx'],
    say: ['2 onions instead of one'],
    judge: now(
      'recipe.docx',
      ['2 onions', '2 carrots', '300 g red lentils'],
      ['1 onion'],
    ),
  },
  {
    id: 'h-garlic',
    kind: 'edit',
    files: ['recipe.docx'],
    say: ['add 3 cloves of garlic to the ingredients'],
    judge: made =>
      now('recipe.docx', [/3 cloves (?:of )?garlic/, '1 onion', '2 carrots'])(
        made,
      ) ??
      (/Ingredients[\s\S]*garlic[\s\S]*Steps/.test(made.text['recipe.docx'])
        ? null
        : 'wrong place'),
  },
  {
    id: 'h-tips',
    kind: 'edit',
    files: ['recipe.docx'],
    say: ['delete the tips'],
    judge: now(
      'recipe.docx',
      ['Cook for 20 minutes', '1 onion'],
      [/tips/i, 'Lemon'],
    ),
  },
  {
    id: 'h-cook',
    kind: 'edit',
    files: ['recipe.docx'],
    say: ['cooking takes 25 minutes not 20'],
    judge: now(
      'recipe.docx',
      ['25 minutes', 'five minutes', '300 g'],
      ['20 minutes'],
    ),
  },
  {
    id: 'h-salt',
    kind: 'none',
    files: ['recipe.docx'],
    say: ['remove the salt'],
    judge: untouched,
  },
  {
    id: 'h-title',
    kind: 'edit',
    files: ['recipe.docx'],
    say: ['the title should say Red lentil soup'],
    judge: now('recipe.docx', [/^# Red lentil soup/m, 'Serves 4', '1 onion']),
  },
  {
    id: 'h-ask-keep',
    kind: 'ask',
    files: ['recipe.docx'],
    say: ['how long can I keep it?'],
    judge: says(/three|3/i),
  },
  {
    id: 'h-ask-vegan',
    kind: 'ask',
    files: ['recipe.docx'],
    say: ['is this vegan?'],
    judge: untouched,
  },
  {
    id: 'h-qty',
    kind: 'edit',
    files: ['inventory.xlsx'],
    say: ['there are 28 bellows'],
    judge: now('inventory.xlsx', [/\| Bellows \| 28 \| 33\.67 \|/, ...STOCK]),
  },
  {
    id: 'h-row',
    kind: 'edit',
    files: ['inventory.xlsx'],
    say: ['new product: Oar, we have 9, they cost 27.5'],
    judge: now('inventory.xlsx', [/\| Oar \| 9 \| 27\.5 \|/, ...STOCK]),
  },
  {
    id: 'h-raise',
    kind: 'edit',
    files: ['inventory.xlsx'],
    say: ['new column: price plus 10 percent'],
    judge: now('inventory.xlsx', [
      /\| Ledger \| 30 \| 12\.08 \| 13\.2[89]/,
      /\| Almanac \| 23 \| 10\.43 \| 11\.47/,
    ]),
  },
  {
    id: 'h-del-col',
    kind: 'edit',
    files: ['inventory.xlsx'],
    say: ['remove mortar and almanac'],
    judge: now('inventory.xlsx', STOCK, ['Mortar', 'Almanac']),
  },
  {
    id: 'h-sheet-ask',
    kind: 'ask',
    files: ['inventory.xlsx'],
    say: ['which item is the most expensive?'],
    judge: says(/trellis/i),
  },
  {
    id: 'h-sheet-ask2',
    kind: 'ask',
    files: ['inventory.xlsx'],
    say: ['how many pieces do we have in total?'],
    judge: says(/176/),
  },
  {
    id: 'h-total',
    kind: 'edit',
    files: ['inventory.xlsx'],
    say: ['add a total row for the quantity'],
    judge: now('inventory.xlsx', [/Total[^\n]*176/i, ...STOCK]),
  },
  {
    id: 'h-budget',
    kind: 'edit',
    files: ['budget.xlsx'],
    say: ['june food was actually 2679, I made a typo'],
    judge: now('budget.xlsx', [
      '| Jun | Food | 1766 | 2679 |',
      '| Jul | Food | 1888 | 3184 |',
    ]),
  },
  {
    id: 'h-budget-ask',
    kind: 'ask',
    files: ['budget.xlsx'],
    say: ['total planned for tools?'],
    judge: says(/5[,. ]?346/),
  },
  {
    id: 'h-deck-title',
    kind: 'edit',
    files: ['roadmap.pptx'],
    say: ['title of the first slide: Canal plan 2027'],
    judge: now(
      'roadmap.pptx',
      ['## Canal plan 2027', 'Spring review', 'Dredging'],
      ['Canal roadmap'],
    ),
  },
  {
    id: 'h-deck-new',
    kind: 'edit',
    files: ['roadmap.pptx'],
    say: ['new slide at the end, Budget, with: 40k for boats, 12k for signs'],
    judge: now('roadmap.pptx', [
      /## Budget[\s\S]*40k for boats[\s\S]*12k for signs/,
      'Ticketing',
    ]),
  },
  {
    id: 'h-deck-none',
    kind: 'none',
    files: ['roadmap.pptx'],
    say: ['delete the slide about staffing'],
    judge: untouched,
  },
  {
    id: 'h-pdf',
    kind: 'pdf',
    files: ['lease.pdf'],
    say: ['remove page 1'],
    judge: made =>
      made.touched.length === 1 && made.pages[made.touched[0]] === 2
        ? null
        : `touched ${made.touched} pages ${JSON.stringify(made.pages)}`,
  },
  {
    id: 'h-slides-from',
    kind: 'convert',
    files: ['recipe.docx'],
    say: ['turn this into a short presentation'],
    judge: made =>
      made.touched.length === 1 &&
      /\.pptx$/.test(made.touched[0]) &&
      /lentil/i.test(made.text[made.touched[0]]) &&
      (made.text[made.touched[0]].match(/^## /gm) ?? []).length >= 2
        ? null
        : `touched ${made.touched}`,
  },
  {
    id: 'h-undoish',
    kind: 'edit',
    files: ['invite.docx'],
    say: ['change the courtyard to the park', 'and say drinks cost 2 euros'],
    judge: now(
      'invite.docx',
      ['park', /2 euros/, '12 July'],
      ['courtyard', 'Drinks are provided'],
    ),
  },
];

/** A fourth set, written after the general fixes and before their results. */
export const FRESH4: Request[] = [
  {
    id: 'k-order',
    kind: 'edit',
    files: ['letter.docx'],
    say: ['wrong order number, its 48231'],
    judge: now(
      'letter.docx',
      ['order 48231', '89 euros', 'Miriam Okafor'],
      ['48213'],
    ),
  },
  {
    id: 'k-price',
    kind: 'edit',
    files: ['letter.docx'],
    say: ['the lamp was 98 euros'],
    judge: now(
      'letter.docx',
      ['98 euros', '4 November', 'broken switch'],
      ['89 euros'],
    ),
  },
  {
    id: 'k-deadline',
    kind: 'edit',
    files: ['letter.docx'],
    say: ['give them until 8 December instead'],
    judge: now(
      'letter.docx',
      ['8 December', '12 and 15 November', '89 euros'],
      ['1 December'],
    ),
  },
  {
    id: 'k-friendly',
    kind: 'edit',
    files: ['letter.docx'],
    say: ['this sounds too harsh, make it friendlier'],
    judge: now(
      'letter.docx',
      [
        '48213',
        /89/,
        /1 December|December 1/,
        'Miriam Okafor',
        'Lindenstraat 14',
      ],
      ['Nobody called me back.'],
    ),
  },
  {
    id: 'k-phone',
    kind: 'edit',
    files: ['letter.docx'],
    say: ['put my phone number 0470 11 22 33 under my address'],
    judge: made =>
      now('letter.docx', ['0470 11 22 33', 'Lindenstraat 14', 'Miriam Okafor'])(
        made,
      ) ??
      (/Lindenstraat 14[\s\S]*0470 11 22 33/.test(made.text['letter.docx'])
        ? null
        : 'wrong place'),
  },
  {
    id: 'k-refund',
    kind: 'edit',
    files: ['letter.docx'],
    say: ["i don't want a new lamp, only the money back"],
    judge: now(
      'letter.docx',
      [/refund|money back/i, '1 December', 'broken switch'],
      [/send a new lamp/],
    ),
  },
  {
    id: 'k-email',
    kind: 'none',
    files: ['letter.docx'],
    say: ['take out my email address'],
    judge: untouched,
  },
  {
    id: 'k-es',
    kind: 'edit',
    files: ['letter.docx'],
    say: ['traduce la carta al español'],
    judge: made => {
      const t = made.text[made.touched[0]] ?? '';
      return made.touched.length === 1 &&
        /48213/.test(t) &&
        /4 de noviembre/i.test(t) &&
        /Miriam Okafor/.test(t) &&
        /interruptor/i.test(t) &&
        !/Dear Sir/.test(t)
        ? null
        : `touched ${made.touched}: ${t.slice(0, 500)}`;
    },
  },
  {
    id: 'k-ask-calls',
    kind: 'ask',
    files: ['letter.docx'],
    say: ['when did I call them?'],
    judge: says(/12.*15/),
  },
  {
    id: 'k-pay',
    kind: 'edit',
    files: ['jobad.docx'],
    say: ['raise the pay to 15.20'],
    judge: now(
      'jobad.docx',
      ['15.20 euros per hour', 'free lunch', '25 days'],
      ['14.50'],
    ),
  },
  {
    id: 'k-task',
    kind: 'edit',
    files: ['jobad.docx'],
    say: ['one more task: water the plants'],
    judge: made =>
      now('jobad.docx', [/water the plants/i, 'Make coffee', 'Close the till'])(
        made,
      ) ??
      (/Your tasks[\s\S]*water the plants[\s\S]*We offer/i.test(
        made.text['jobad.docx'],
      )
        ? null
        : 'wrong place'),
  },
  {
    id: 'k-notask',
    kind: 'edit',
    files: ['jobad.docx'],
    say: ["they don't have to close the till"],
    judge: now(
      'jobad.docx',
      ['Make coffee', 'Serve guests', '14.50'],
      [/close the till/i],
    ),
  },
  {
    id: 'k-apply',
    kind: 'edit',
    files: ['jobad.docx'],
    say: ['people can also apply by phone: 09 555 12 12'],
    judge: made =>
      now('jobad.docx', [
        '09 555 12 12',
        'jobs@morninglight.example',
        '10 January',
      ])(made) ??
      (/How to apply[\s\S]*09 555 12 12/.test(made.text['jobad.docx'])
        ? null
        : 'wrong place'),
  },
  {
    id: 'k-intro',
    kind: 'edit',
    files: ['jobad.docx'],
    say: ['rewrite the first paragraph so it is more inviting'],
    judge: now(
      'jobad.docx',
      ['Morning Light', /1 February|February 1/, 'Make coffee', '25 days'],
      ['is looking for a barista from'],
    ),
  },
  {
    id: 'k-section',
    kind: 'edit',
    files: ['jobad.docx'],
    say: ['add a section About us saying we opened in 2011 and have two cafes'],
    judge: now('jobad.docx', [
      /## About us[\s\S]*2011/i,
      /two caf/i,
      '25 days',
      'Make coffee',
    ]),
  },
  {
    id: 'k-ask-holiday',
    kind: 'ask',
    files: ['jobad.docx'],
    say: ['how many days off do they get'],
    judge: says(/25/),
  },
  {
    id: 'k-sold',
    kind: 'edit',
    files: ['inventory.xlsx'],
    say: ['we sold 5 trellises'],
    judge: now('inventory.xlsx', [/\| Trellis \| 31 \| 78\.03 \|/, STOCK[0]]),
  },
  {
    id: 'k-prices',
    kind: 'edit',
    files: ['inventory.xlsx'],
    say: ['the mortar costs 24 now'],
    judge: now('inventory.xlsx', [/\| Mortar \| 4 \| 24 \|/, ...STOCK]),
  },
  {
    id: 'k-name',
    kind: 'edit',
    files: ['inventory.xlsx'],
    say: ['rename kiln to Small kiln'],
    judge: now('inventory.xlsx', [
      /\| Small kiln \| 57 \| 70\.66 \|/i,
      '| Ledger | 30 | 12.08 |',
    ]),
  },
  {
    id: 'k-half',
    kind: 'edit',
    files: ['inventory.xlsx'],
    say: ['add a column with half of the price'],
    judge: now('inventory.xlsx', [
      /\| Ledger \| 30 \| 12\.08 \| 6\.04/,
      /\| Mortar \| 4 \| 22\.49 \| 11\.2/,
    ]),
  },
  {
    id: 'k-gone',
    kind: 'edit',
    files: ['inventory.xlsx'],
    say: ["we don't sell ledgers anymore"],
    judge: now(
      'inventory.xlsx',
      ['| Kiln | 57 | 70.66 |', 'Almanac'],
      ['Ledger'],
    ),
  },
  {
    id: 'k-low',
    kind: 'ask',
    files: ['inventory.xlsx'],
    say: ['what are we almost out of?'],
    judge: says(/lantern/i),
  },
  {
    id: 'k-month',
    kind: 'ask',
    files: ['budget.xlsx'],
    say: ['how much did we actually spend in july'],
    judge: says(/3[,. ]?184/),
  },
  {
    id: 'k-budget-add',
    kind: 'edit',
    files: ['budget.xlsx'],
    say: ['add december: food, planned 1500, spent 1720'],
    judge: now('budget.xlsx', [
      /\| Dec\w* \| Food \| 1500 \| 1720 \|/i,
      '| Jul | Food | 1888 | 3184 |',
    ]),
  },
  {
    id: 'k-deck-order',
    kind: 'edit',
    files: ['roadmap.pptx'],
    say: ['dredging is not done yet, move it to Now'],
    judge: made =>
      now('roadmap.pptx', ['Dredging', 'Signage', 'Ferry trial'])(made) ??
      (/## Now[\s\S]*Dredging/.test(made.text['roadmap.pptx']) &&
      !/## Done[\s\S]*Dredging[\s\S]*## Now/.test(made.text['roadmap.pptx'])
        ? null
        : 'not moved'),
  },
  {
    id: 'k-deck-edit',
    kind: 'edit',
    files: ['roadmap.pptx'],
    say: ['its a summer review, not spring'],
    judge: now(
      'roadmap.pptx',
      [/Summer review/i, 'Dredging', 'Ticketing'],
      ['Spring review'],
    ),
  },
  {
    id: 'k-deck-two',
    kind: 'edit',
    files: ['roadmap.pptx'],
    say: ['add a slide Next with the points New pier and Night boats'],
    judge: now('roadmap.pptx', [
      /## Next[\s\S]*New pier[\s\S]*Night boats/,
      'Ticketing',
    ]),
  },
  {
    id: 'k-pdf-turn',
    kind: 'pdf',
    files: ['lease.pdf'],
    say: ['page 3 is upside down, fix it'],
    judge: made =>
      made.touched.length === 1 && made.pages[made.touched[0]] === 3
        ? null
        : `touched ${made.touched} pages ${JSON.stringify(made.pages)}`,
  },
  {
    id: 'k-excel',
    kind: 'convert',
    files: ['inventory.xlsx'],
    say: ['make a pdf of this list'],
    judge: made =>
      made.touched.length === 1 &&
      /\.pdf$/.test(made.touched[0]) &&
      /Trellis/.test(made.text[made.touched[0]])
        ? null
        : `touched ${made.touched}`,
  },
  {
    id: 'k-follow',
    kind: 'edit',
    files: ['jobad.docx'],
    say: ['they get 28 days of holiday', 'and free coffee too'],
    judge: now(
      'jobad.docx',
      ['28 days', /free coffee/i, 'free lunch', '14.50'],
      ['25 days'],
    ),
  },
];

export const FRESH5: Request[] = [
  {
    id: 'm-job',
    kind: 'edit',
    files: ['cv.docx'],
    say: [
      'since january 2026 i work at Hospital Sao Joao as head nurse, add that',
    ],
    judge: now('cv.docx', [
      /## Work[\s\S]*(?:S[aã]o Jo[aã]o[\s\S]*head nurse|head nurse[\s\S]*S[aã]o Jo[aã]o)[\s\S]*## Education/i,
      'Santa Clara',
      'Boavista',
    ]),
  },
  {
    id: 'm-lang',
    kind: 'edit',
    files: ['cv.docx'],
    say: ['i also speak a little french'],
    judge: now('cv.docx', [
      /## Languages[\s\S]*French/i,
      'Hindi',
      'Portuguese',
    ]),
  },
  {
    id: 'm-mail',
    kind: 'edit',
    files: ['cv.docx'],
    say: ['my new mail is priya@nair.example'],
    judge: now(
      'cv.docx',
      ['priya@nair.example', 'Nurse in Porto'],
      ['priya.nair@mail.example'],
    ),
  },
  {
    id: 'm-profile',
    kind: 'edit',
    files: ['cv.docx'],
    say: ['make the profile sound more confident'],
    judge: now(
      'cv.docx',
      [/eight|8/, /emergency/i, 'Boavista', '## Profile'],
      ['I stay calm when it gets busy and I like to train new colleagues.'],
    ),
  },
  {
    id: 'm-years',
    kind: 'edit',
    files: ['cv.docx'],
    say: ['its nine years of experience not eight'],
    judge: now('cv.docx', ['nine years', 'emergency care'], ['eight years']),
  },
  {
    id: 'm-oldjob',
    kind: 'edit',
    files: ['cv.docx'],
    say: ['leave out the clinic job'],
    judge: now('cv.docx', ['Santa Clara', 'Degree in nursing'], ['Boavista']),
  },
  {
    id: 'm-cv-ask',
    kind: 'ask',
    files: ['cv.docx'],
    say: ['where did she work in 2018?'],
    judge: says(/Boavista/),
  },
  {
    id: 'm-cv-fr',
    kind: 'edit',
    files: ['cv.docx'],
    say: ['translate it to french'],
    judge: made => {
      const t = made.text[made.touched[0]] ?? '';
      return made.touched.length === 1 &&
        /infirmi/i.test(t) &&
        /Boavista/.test(t) &&
        /2019/.test(t) &&
        !/Nurse with|Degree in/.test(t)
        ? null
        : `touched ${made.touched}: ${t.slice(0, 500)}`;
    },
  },
  {
    id: 'm-fee',
    kind: 'edit',
    files: ['rules.docx'],
    say: ['fees go up to 135 from next year'],
    judge: now(
      'rules.docx',
      ['135 euros', 'Students pay half', '45 euros'],
      ['120'],
    ),
  },
  {
    id: 'm-henrik',
    kind: 'edit',
    files: ['rules.docx'],
    say: ['Henrik left, its Saskia now'],
    judge: now('rules.docx', ['given out by Saskia', '45 euros'], ['Henrik']),
  },
  {
    id: 'm-sunday',
    kind: 'edit',
    files: ['rules.docx'],
    say: ['we are closed on sundays now'],
    judge: now(
      'rules.docx',
      [/closed/i, /8:00/, '120 euros'],
      ['9:00 to 13:00'],
    ),
  },
  {
    id: 'm-rule',
    kind: 'edit',
    files: ['rules.docx'],
    say: [
      'new rule under boats: no boat goes out when the wind is above force 5',
    ],
    judge: made =>
      now('rules.docx', [/force 5/i, 'red book'])(made) ??
      (/## Boats[\s\S]*force 5[\s\S]*## Fees/i.test(made.text['rules.docx'])
        ? null
        : 'wrong place'),
  },
  {
    id: 'm-simple',
    kind: 'edit',
    files: ['rules.docx'],
    say: ['can you rewrite the boats part in simpler words'],
    judge: now(
      'rules.docx',
      [
        /## Boats/,
        /wash|clean/i,
        /red/i,
        '120 euros',
        'Lost keys cost 45 euros',
      ],
      ['Damage is written in the red book on the same day.'],
    ),
  },
  {
    id: 'm-dogs',
    kind: 'none',
    files: ['rules.docx'],
    say: ['remove the part about dogs'],
    judge: untouched,
  },
  {
    id: 'm-lost',
    kind: 'ask',
    files: ['rules.docx'],
    say: ['what happens if I lose my key'],
    judge: says(/45/),
  },
  {
    id: 'm-bo',
    kind: 'edit',
    files: ['guests.xlsx'],
    say: ['Bo is coming after all'],
    judge: now('guests.xlsx', [
      /\| Bo \| work \| yes \| 0 \|/i,
      '| Felix | friends | no | 0 |',
      '| Dmitri | friends | maybe | 0 |',
    ]),
  },
  {
    id: 'm-gina',
    kind: 'edit',
    files: ['guests.xlsx'],
    say: ['add Gina from work, shes coming with 2 kids'],
    judge: now('guests.xlsx', [
      /\| Gina \| work \| yes \| 2 \|/i,
      '| Felix | friends | no | 0 |',
    ]),
  },
  {
    id: 'm-felix',
    kind: 'edit',
    files: ['guests.xlsx'],
    say: ['take Felix off the list'],
    judge: now(
      'guests.xlsx',
      ['| Esra | work | yes | 3 |', 'Dmitri'],
      ['Felix'],
    ),
  },
  {
    id: 'm-kids',
    kind: 'ask',
    files: ['guests.xlsx'],
    say: ['how many kids are coming in total'],
    judge: says(/\b6\b|six/i),
  },
  {
    id: 'm-table',
    kind: 'edit',
    files: ['guests.xlsx'],
    say: ['add a column Table and leave it empty'],
    judge: now('guests.xlsx', [
      /\| Name \| Group \| Coming \| Children \| Table \|/i,
      /\| Amara \| family \| yes \| 2 \|/,
    ]),
  },
  {
    id: 'm-pay',
    kind: 'edit',
    files: ['hours.xlsx'],
    say: ['add a column with what i earn each day'],
    judge: now('hours.xlsx', [
      /\| Bakery Lund \| 4 \| 55 \| 220 \|/,
      /\| Museum \| 7\.5 \| 60 \| 450 \|/,
    ]),
  },
  {
    id: 'm-late',
    kind: 'edit',
    files: ['hours.xlsx'],
    say: ['on 9 march i worked 8 hours not 6'],
    judge: now('hours.xlsx', [
      /\| School \| 8 \| 48 \|/,
      /\| Museum \| 5 \| 60 \|/,
    ]),
  },
  {
    id: 'm-rate',
    kind: 'edit',
    files: ['hours.xlsx'],
    say: ['the bakery pays 58 now, change it everywhere'],
    judge: now('hours.xlsx', [
      /Lund \| 4 \| 58 \|/,
      /Lund \| 3 \| 58 \|/,
      /School \| 6 \| 48 \|/,
      /Museum \| 5 \| 60 \|/,
    ]),
  },
  {
    id: 'm-museum',
    kind: 'ask',
    files: ['hours.xlsx'],
    say: ['how many hours did i do for the museum'],
    judge: says(/12[.,]5/),
  },
  {
    id: 'm-hours-pdf',
    kind: 'convert',
    files: ['hours.xlsx'],
    say: ['can i have this as a pdf'],
    judge: made =>
      made.touched.length === 1 &&
      /\.pdf$/.test(made.touched[0]) &&
      /School/.test(made.text[made.touched[0]])
        ? null
        : `touched ${made.touched}`,
  },
  {
    id: 'm-train',
    kind: 'edit',
    files: ['trip.pptx'],
    say: ['the train leaves at 8:42'],
    judge: now('trip.pptx', ['8:42', 'north entrance', 'Boat tour'], ['8:12']),
  },
  {
    id: 'm-lunch',
    kind: 'edit',
    files: ['trip.pptx'],
    say: ['scrap the boat tour, its too expensive'],
    judge: now(
      'trip.pptx',
      ['Lunch in the park', 'Chocolate museum', 'Raincoat'],
      ['Boat tour'],
    ),
  },
  {
    id: 'm-bring',
    kind: 'edit',
    files: ['trip.pptx'],
    say: ['they should also bring a water bottle'],
    judge: made =>
      now('trip.pptx', [/water bottle/i, 'Raincoat', '10 euros'])(made) ??
      (/Bring along[\s\S]*water bottle/i.test(made.text['trip.pptx'])
        ? null
        : 'wrong place'),
  },
  {
    id: 'm-slide',
    kind: 'edit',
    files: ['trip.pptx'],
    say: [
      'put a last slide with the phone number of the teacher: 0499 22 33 44',
    ],
    judge: made =>
      now('trip.pptx', ['0499 22 33 44', 'Raincoat'])(made) ??
      (/Bring along[\s\S]*## [\s\S]*0499 22 33 44/.test(made.text['trip.pptx'])
        ? null
        : 'wrong place'),
  },
  {
    id: 'm-follow',
    kind: 'edit',
    files: ['trip.pptx'],
    say: ['rename the trip to Ghent', 'and the museum is the design museum'],
    judge: now(
      'trip.pptx',
      [/trip to Ghent/i, /design museum/i, 'Boat tour'],
      ['Bruges', 'Chocolate museum'],
    ),
  },
];

export const FRESH6: Request[] = [
  {
    id: 'n-fence',
    kind: 'edit',
    files: ['news.docx'],
    say: ['the work day moved to sunday 15 june'],
    judge: now(
      'news.docx',
      [/Sunday,? 15 June/i, 'gloves', '18:00'],
      ['14 June'],
    ),
  },
  {
    id: 'n-tank',
    kind: 'edit',
    files: ['news.docx'],
    say: ['we bought the water tank so we have 122 euros left'],
    judge: now('news.docx', ['122', 'Tariq'], ['412']),
  },
  {
    id: 'n-member',
    kind: 'edit',
    files: ['news.docx'],
    say: ['mention Yusuf as a new member too'],
    judge: now('news.docx', [
      /## People[\s\S]*Yusuf/,
      'Tariq',
      'Ingrid',
      'Rosa',
    ]),
  },
  {
    id: 'n-short',
    kind: 'edit',
    files: ['news.docx'],
    say: ['the whole thing is too long, cut it down'],
    judge: made =>
      now('news.docx', [/14 June|June 14/, /tomato/i])(made) ??
      (made.text['news.docx'].length < 440 ? null : 'not shorter'),
  },
  {
    id: 'n-money',
    kind: 'edit',
    files: ['news.docx'],
    say: ['i dont want the money part in there'],
    judge: now(
      'news.docx',
      ['Wednesday', 'gloves', 'Tariq', 'Rosa'],
      ['412', '290', '## Money'],
    ),
  },
  {
    id: 'n-helpers',
    kind: 'ask',
    files: ['news.docx'],
    say: ['do helpers have to pay for lunch'],
    judge: says(/free|no\b/i),
  },
  {
    id: 'n-title',
    kind: 'edit',
    files: ['news.docx'],
    say: ['title should be Garden news June'],
    judge: made =>
      now(
        'news.docx',
        [/Garden news June/i, 'tomatoes'],
        ['Newsletter of the Maple'],
      )(made),
  },
  {
    id: 'n-parking',
    kind: 'none',
    files: ['news.docx'],
    say: ['change the parking fee to 5 euros'],
    judge: untouched,
  },
  {
    id: 'n-price',
    kind: 'edit',
    files: ['course.docx'],
    say: ['course is 195 now'],
    judge: now(
      'course.docx',
      ['195 euros', 'not included', 'mateo@lightroom.example'],
      ['180'],
    ),
  },
  {
    id: 'n-learn',
    kind: 'edit',
    files: ['course.docx'],
    say: ['we also do night photos'],
    judge: now('course.docx', [
      /## What you learn[\s\S]*night photo[\s\S]*## Dates/i,
      'Portraits',
      'Light and shadow',
    ]),
  },
  {
    id: 'n-noedit',
    kind: 'edit',
    files: ['course.docx'],
    say: ['no editing on the phone this time'],
    judge: now(
      'course.docx',
      ['Portraits', 'Light and shadow', '180 euros'],
      ['Editing on your phone'],
    ),
  },
  {
    id: 'n-teacher',
    kind: 'edit',
    files: ['course.docx'],
    say: ['Mateo is ill, Clara Nunes takes over'],
    judge: now(
      'course.docx',
      ['Clara Nunes', '180 euros', 'Portraits'],
      ['Teacher: Mateo'],
    ),
  },
  {
    id: 'n-cheer',
    kind: 'edit',
    files: ['course.docx'],
    say: ['make the sign up part friendlier'],
    judge: now(
      'course.docx',
      ['mateo@lightroom.example', /1 October|October 1/, '180 euros'],
      ['Write to mateo@lightroom.example before 1 October.'],
    ),
  },
  {
    id: 'n-hours',
    kind: 'ask',
    files: ['course.docx'],
    say: ['how long is one lesson?'],
    judge: says(/2|two/i),
  },
  {
    id: 'n-de',
    kind: 'edit',
    files: ['course.docx'],
    say: ['übersetze das bitte auf deutsch'],
    judge: made => {
      const t = made.text[made.touched[0]] ?? '';
      return made.touched.length === 1 &&
        /180/.test(t) &&
        /Mateo Silva/.test(t) &&
        /Dienstag/i.test(t) &&
        !/What you learn|The course costs/.test(t)
        ? null
        : `touched ${made.touched}: ${t.slice(0, 500)}`;
    },
  },
  {
    id: 'n-trout',
    kind: 'edit',
    files: ['menu.xlsx'],
    say: ['trout is sold out, delete it'],
    judge: now(
      'menu.xlsx',
      ['| Chickpea curry | main | 13 | yes |', 'Lemon tart'],
      [/trout/i],
    ),
  },
  {
    id: 'n-risotto',
    kind: 'edit',
    files: ['menu.xlsx'],
    say: ['the risotto is vegan now'],
    judge: now('menu.xlsx', [
      /Mushroom risotto \| main \| 14\.5 \| yes/,
      /Lemon tart \| dessert \| 7 \| no/,
    ]),
  },
  {
    id: 'n-cake',
    kind: 'edit',
    files: ['menu.xlsx'],
    say: ['new dessert: chocolate cake, 8 euros, not vegan'],
    judge: now('menu.xlsx', [
      /\| chocolate cake \| dessert \| 8 \| no \|/i,
      'Lemon tart',
    ]),
  },
  {
    id: 'n-up',
    kind: 'edit',
    files: ['menu.xlsx'],
    say: ['add a column with the prices 10% higher'],
    judge: now('menu.xlsx', [
      /Tomato soup \| starter \| 6\.5 \| yes \| 7\.15/,
      /Lemon tart \| dessert \| 7 \| no \| 7\.7/,
    ]),
  },
  {
    id: 'n-avg',
    kind: 'ask',
    files: ['menu.xlsx'],
    say: ['what does a main course cost on average'],
    judge: says(/15[.,]1/),
  },
  {
    id: 'n-vegan',
    kind: 'ask',
    files: ['menu.xlsx'],
    say: ['which dishes can a vegan eat'],
    judge: says(/tomato soup/i, /curry/i),
  },
  {
    id: 'n-emma',
    kind: 'edit',
    files: ['loans.xlsx'],
    say: ['Oscar brought Emma back'],
    judge: now('loans.xlsx', [
      /\| Emma \| Oscar \| 9 May \| yes \|/,
      /\| Beloved \| Petra \| 21 May \| no \|/,
      /\| Ulysses \| Nadia \| 17 May \| no \|/,
    ]),
  },
  {
    id: 'n-extend',
    kind: 'edit',
    files: ['loans.xlsx'],
    say: ['Petra can keep it until 4 june'],
    judge: now('loans.xlsx', [
      /\| Beloved \| Petra \| (?:0?4 June|June 4) \| no \|/i,
      /\| Emma \| Oscar \| 9 May \| no \|/,
    ]),
  },
  {
    id: 'n-late',
    kind: 'ask',
    files: ['loans.xlsx'],
    say: ['who still has books?'],
    judge: says(/Oscar/, /Petra/, /Nadia/),
  },
  {
    id: 'n-loans-word',
    kind: 'convert',
    files: ['loans.xlsx'],
    say: ['put this in a word file'],
    judge: made =>
      made.touched.length === 1 &&
      /\.docx$/.test(made.touched[0]) &&
      /Ulysses/.test(made.text[made.touched[0]])
        ? null
        : `touched ${made.touched}`,
  },
  {
    id: 'n-fixed',
    kind: 'edit',
    files: ['pitch2.pptx'],
    say: ['price is 39 not 35'],
    judge: now('pitch2.pptx', ['39 euros', 'We come to you'], ['35']),
  },
  {
    id: 'n-omar',
    kind: 'edit',
    files: ['pitch2.pptx'],
    say: ['Omar does marketing, not planning'],
    judge: now(
      'pitch2.pptx',
      [/Omar, marketing/i, 'Lena, mechanic'],
      ['planning'],
    ),
  },
  {
    id: 'n-ask-slide',
    kind: 'edit',
    files: ['pitch2.pptx'],
    say: [
      'add a slide at the end called Next steps: find a van, first 20 customers',
    ],
    judge: made =>
      now('pitch2.pptx', [
        /Team[\s\S]*## Next steps[\s\S]*van[\s\S]*20 customers/i,
      ])(made),
  },
  {
    id: 'n-swap',
    kind: 'edit',
    files: ['pitch2.pptx'],
    say: ['call the second slide Why now'],
    judge: now(
      'pitch2.pptx',
      [/## Why now[\s\S]*Shops are far away/i, '## Team'],
      ['## The problem'],
    ),
  },
  {
    id: 'n-follow',
    kind: 'edit',
    files: ['menu.xlsx'],
    say: ['tomato soup is 7 now', 'the salad too'],
    judge: now('menu.xlsx', [
      /Tomato soup \| starter \| 7 \|/,
      /Goat cheese salad \| starter \| 7 \|/,
      /Lemon tart \| dessert \| 7 \|/,
    ]),
  },
];

export const FRESH7: Request[] = [
  {
    id: 'o-code',
    kind: 'edit',
    files: ['house.docx'],
    say: ['the key code is 9025 now'],
    judge: now('house.docx', ['9025', 'blue door', '15:00'], ['4471']),
  },
  {
    id: 'o-checkin',
    kind: 'edit',
    files: ['house.docx'],
    say: ['people can only check in from 4 pm'],
    judge: now('house.docx', [/16:00|4 ?pm/i, '4471', '11:00'], ['15:00']),
  },
  {
    id: 'o-wifi',
    kind: 'edit',
    files: ['house.docx'],
    say: ['add a part about the wifi: network Seaside, password gull2024'],
    judge: now(
      'house.docx',
      [
        /## .*(?:wi-?fi|internet|network)[\s\S]*Seaside[\s\S]*gull2024/i,
        'Helena Brandt',
        '4471',
      ],
      [],
    ),
  },
  {
    id: 'o-plastic',
    kind: 'edit',
    files: ['house.docx'],
    say: ['plastic goes out on thursday, put that with the rubbish'],
    judge: now(
      'house.docx',
      [
        /## Rubbish[\s\S]*plastic[\s\S]*Thursday[\s\S]*## Departure/i,
        'Paper goes out on Monday',
        'by the church',
      ],
      [],
    ),
  },
  {
    id: 'o-nofee',
    kind: 'edit',
    files: ['house.docx'],
    say: ['we dont charge for leaving late anymore'],
    judge: now('house.docx', ['11:00', 'kitchen table'], ['30 euros']),
  },
  {
    id: 'o-friendly',
    kind: 'edit',
    files: ['house.docx'],
    say: ['make the heating bit sound friendlier'],
    judge: now(
      'house.docx',
      [/16/, '4471', 'Paper goes out on Monday'],
      ['Please turn the heating down to 16 degrees when you go out.'],
    ),
  },
  {
    id: 'o-sign',
    kind: 'edit',
    files: ['house.docx'],
    say: ['its from Helena and Tom Brandt'],
    judge: now('house.docx', [/Helena and Tom Brandt/, '4471'], []),
  },
  {
    id: 'o-dogs',
    kind: 'none',
    files: ['house.docx'],
    say: ['remove the part about dogs'],
    judge: untouched,
  },
  {
    id: 'o-askout',
    kind: 'ask',
    files: ['house.docx'],
    say: ['when do they have to be out'],
    judge: says(/11/),
  },
  {
    id: 'o-es',
    kind: 'edit',
    files: ['house.docx'],
    say: ['translate it to spanish'],
    judge: made => {
      const t = made.text[made.touched[0]] ?? '';
      return made.touched.length === 1 &&
        /4471/.test(t) &&
        /Helena Brandt/.test(t) &&
        /llave/i.test(t) &&
        !/Please turn/.test(t)
        ? null
        : `touched ${made.touched}: ${t.slice(0, 500)}`;
    },
  },
  {
    id: 'o-name',
    kind: 'edit',
    files: ['cover.docx'],
    say: ['its Mrs Dupont'],
    judge: now(
      'cover.docx',
      ['Mrs Dupont', 'Namur', 'Amira Haddad'],
      ['Mr Dupont'],
    ),
  },
  {
    id: 'o-start',
    kind: 'edit',
    files: ['cover.docx'],
    say: ['i can already start in august'],
    judge: now(
      'cover.docx',
      [/August/i, '0478 55 66 77', 'six years'],
      ['1 September'],
    ),
  },
  {
    id: 'o-years',
    kind: 'edit',
    files: ['cover.docx'],
    say: ['six years should be eight'],
    judge: now('cover.docx', ['eight years', 'Thursdays'], ['six years']),
  },
  {
    id: 'o-driving',
    kind: 'edit',
    files: ['cover.docx'],
    say: ['say somewhere that i have a driving licence'],
    judge: now(
      'cover.docx',
      [
        /driving licen[cs]e/i,
        'Namur',
        'six years',
        '1 September',
        'Kind regards',
      ],
      [],
    ),
  },
  {
    id: 'o-shop',
    kind: 'edit',
    files: ['cover.docx'],
    say: ['leave out the paragraph about the book shop'],
    judge: now(
      'cover.docx',
      ['six years', '1 September', 'Amira Haddad'],
      ['Namur', 'listen to people'],
    ),
  },
  {
    id: 'o-formal',
    kind: 'edit',
    files: ['cover.docx'],
    say: ['can you make the first paragraph a bit stronger'],
    judge: now(
      'cover.docx',
      [/reading club/i, 'Namur', '1 September'],
      [
        'I run the reading club on Thursdays and I teach children how to find books.',
      ],
    ),
  },
  {
    id: 'o-coverpdf',
    kind: 'convert',
    files: ['cover.docx'],
    say: ['send me this as pdf'],
    judge: made =>
      made.touched.length === 1 &&
      /\.pdf$/.test(made.touched[0]) &&
      /Namur/.test(made.text[made.touched[0]])
        ? null
        : `touched ${made.touched}`,
  },
  {
    id: 'o-mugs',
    kind: 'edit',
    files: ['stock.xlsx'],
    say: ['sold 4 mugs'],
    judge: now(
      'stock.xlsx',
      [/Mugs \| B1 \| 18 \| 7 \|/, /Soap \| A2 \| 15 \| 4 \|/],
      [],
    ),
  },
  {
    id: 'o-soapmove',
    kind: 'edit',
    files: ['stock.xlsx'],
    say: ['soap is on shelf C2 now'],
    judge: now(
      'stock.xlsx',
      [/Soap \| C2 \| 15 \| 4 \|/, /Mugs \| B1 \| 22/],
      [],
    ),
  },
  {
    id: 'o-newitem',
    kind: 'edit',
    files: ['stock.xlsx'],
    say: ['we also got 30 notebooks on shelf D1, 3 euros each'],
    judge: now(
      'stock.xlsx',
      [/\| Notebooks? \| D1 \| 30 \| 3 \|/i, /Postcards \| C1 \| 120 \| 1 \|/],
      [],
    ),
  },
  {
    id: 'o-worth',
    kind: 'edit',
    files: ['stock.xlsx'],
    say: ['i want a column that shows what each item is worth in total'],
    judge: now(
      'stock.xlsx',
      [
        /Candles \| A1 \| 40 \| 2\.5 \| 100 \|/,
        /Tea towels \| B2 \| 9 \| 6 \| 54 \|/,
      ],
      [],
    ),
  },
  {
    id: 'o-all',
    kind: 'ask',
    files: ['stock.xlsx'],
    say: ['what is the whole stock worth?'],
    judge: says(/488/),
  },
  {
    id: 'o-paid',
    kind: 'edit',
    files: ['team.xlsx'],
    say: ['Malik and Dario have paid'],
    judge: now(
      'team.xlsx',
      [
        /Malik \| defender \| 2 \| yes/,
        /Dario \| striker \| 8 \| yes/,
        /Joris \| striker \| 11 \| yes/,
      ],
      [],
    ),
  },
  {
    id: 'o-goal',
    kind: 'edit',
    files: ['team.xlsx'],
    say: ['joris scored two more'],
    judge: now(
      'team.xlsx',
      [/Joris \| striker \| 13 \|/, /Dario \| striker \| 8 \|/],
      [],
    ),
  },
  {
    id: 'o-wim',
    kind: 'edit',
    files: ['team.xlsx'],
    say: ['Wim left the team'],
    judge: now(
      'team.xlsx',
      ['| Sven |', '| Malik |', '| Joris |', '| Dario |'],
      ['Wim'],
    ),
  },
  {
    id: 'o-who',
    kind: 'ask',
    files: ['team.xlsx'],
    say: ['who hasnt paid yet?'],
    judge: says(/Malik/, /Dario/),
  },
  {
    id: 'o-hive',
    kind: 'edit',
    files: ['talk.pptx'],
    say: ['a hive is 210 now'],
    judge: now('talk.pptx', [/hive for 210/, 'A suit and gloves'], ['180']),
  },
  {
    id: 'o-winter',
    kind: 'edit',
    files: ['talk.pptx'],
    say: ['another mistake is not feeding them in winter'],
    judge: now(
      'talk.pptx',
      [/## Mistakes[\s\S]*winter[\s\S]*## Questions/i, 'Harvesting too early'],
      [],
    ),
  },
  {
    id: 'o-cutq',
    kind: 'edit',
    files: ['talk.pptx'],
    say: ['i dont need the questions slide'],
    judge: now(
      'talk.pptx',
      ['Harvesting too early', 'A suit and gloves'],
      ['## Questions', 'Petra'],
    ),
  },
  {
    id: 'o-follow',
    kind: 'edit',
    files: ['talk.pptx'],
    say: ['Petra is on holiday, its Lucas', 'and the club meets on tuesday'],
    judge: now(
      'talk.pptx',
      [/Ask Lucas/, /Tuesday/i, 'Harvesting too early'],
      ['Petra', 'Monday'],
    ),
  },
];

export const FRESH8: Request[] = [
  {
    id: 'q-thursday',
    kind: 'edit',
    files: ['contract.docx'],
    say: ['Olga comes on Thursdays from now on'],
    judge: now(
      'contract.docx',
      [/Thursday/, '9:00 to 12:00', 'two bathrooms'],
      ['Tuesday'],
    ),
  },
  {
    id: 'q-rate',
    kind: 'edit',
    files: ['contract.docx'],
    say: ['we agreed on 24 an hour'],
    judge: now(
      'contract.docx',
      ['24 euros', '14 days', '60 euros'],
      ['22 euros'],
    ),
  },
  {
    id: 'q-keys',
    kind: 'edit',
    files: ['contract.docx'],
    say: ['she has two keys'],
    judge: now(
      'contract.docx',
      [/two keys/i, '60 euros', 'Olga Petrova'],
      ['gets one key'],
    ),
  },
  {
    id: 'q-notice',
    kind: 'edit',
    files: ['contract.docx'],
    say: ['notice period is 2 months'],
    judge: now(
      'contract.docx',
      [/(?:two|2) months/i, 'Both sides', '14 days'],
      ['one month'],
    ),
  },
  {
    id: 'q-windows',
    kind: 'edit',
    files: ['contract.docx'],
    say: ['put in that the windows are cleaned once a month'],
    judge: now(
      'contract.docx',
      [/window/i, /once a month/i, 'two bathrooms', '22 euros', 'Olga Petrova'],
      [],
    ),
  },
  {
    id: 'q-nervous',
    kind: 'none',
    files: ['contract.docx'],
    say: ['i have to sign this tomorrow and i am nervous'],
    judge: untouched,
  },
  {
    id: 'q-keyask',
    kind: 'ask',
    files: ['contract.docx'],
    say: ['what happens if she loses the key'],
    judge: says(/60/),
  },
  {
    id: 'q-nl',
    kind: 'edit',
    files: ['contract.docx'],
    say: ['vertaal dit contract naar het nederlands'],
    judge: made => {
      const t = made.text[made.touched[0]] ?? '';
      return made.touched.length === 1 &&
        /Olga Petrova/.test(t) &&
        /22/.test(t) &&
        /sleutel/i.test(t) &&
        !/The cleaner/.test(t)
        ? null
        : `touched ${made.touched}: ${t.slice(0, 500)}`;
    },
  },
  {
    id: 'q-hall',
    kind: 'edit',
    files: ['class.docx'],
    say: ['the gym is being painted, we meet in the library'],
    judge: now(
      'class.docx',
      [/library/i, '8 October', '19:30', 'school fair'],
      ['in the gym'],
    ),
  },
  {
    id: 'q-fair',
    kind: 'edit',
    files: ['class.docx'],
    say: ['the fair is cancelled so thats not a topic'],
    judge: now(
      'class.docx',
      ['swimming lessons', 'reading corner'],
      ['school fair'],
    ),
  },
  {
    id: 'q-trip',
    kind: 'edit',
    files: ['class.docx'],
    say: ['we also want to discuss the trip to the zoo'],
    judge: now(
      'class.docx',
      [/zoo/i, 'The school fair', '1 October', 'Mrs Janssens'],
      [],
    ),
  },
  {
    id: 'q-reply',
    kind: 'edit',
    files: ['class.docx'],
    say: ['they have until 3 october to reply'],
    judge: now(
      'class.docx',
      ['3 October', '8 October', '19:30'],
      ['1 October'],
    ),
  },
  {
    id: 'q-teacher',
    kind: 'edit',
    files: ['class.docx'],
    say: ['Mr Claes is signing it instead'],
    judge: now(
      'class.docx',
      ['Mr Claes', 'swimming lessons'],
      ['Mrs Janssens'],
    ),
  },
  {
    id: 'q-warm',
    kind: 'edit',
    files: ['class.docx'],
    say: ['can you make it sound a bit warmer'],
    judge: now(
      'class.docx',
      [/8 October/, /19:30|7:30 ?pm/i, /fair/i],
      [
        'We would like to meet you on Wednesday 8 October at 19:30 in the gym. The evening lasts about an hour.\n\nWe will talk about:',
      ],
    ),
  },
  {
    id: 'q-slides',
    kind: 'convert',
    files: ['class.docx'],
    say: ['make slides out of this'],
    judge: made =>
      made.touched.length === 1 &&
      /\.pptx$/.test(made.touched[0]) &&
      /swimming/i.test(made.text[made.touched[0]])
        ? null
        : `touched ${made.touched}`,
  },
  {
    id: 'q-thanks',
    kind: 'none',
    files: ['class.docx'],
    say: ['thanks, i will print the parents letter at school'],
    judge: untouched,
  },
  {
    id: 'q-food',
    kind: 'edit',
    files: ['budget.xlsx'],
    say: ['we spent another 60 on food'],
    judge: now(
      'budget.xlsx',
      [/Food \| 600 \| 510/, /Venue \| 800 \| 800/],
      [],
    ),
  },
  {
    id: 'q-photo',
    kind: 'edit',
    files: ['budget.xlsx'],
    say: ['we need a photographer too, planned 400, nothing spent yet'],
    judge: now(
      'budget.xlsx',
      [/Photograph\w* \| 400 \| 0/i, /Flowers \| 150 \| 90/],
      [],
    ),
  },
  {
    id: 'q-leftcol',
    kind: 'edit',
    files: ['budget.xlsx'],
    say: ['add a column with whats left for each'],
    judge: now(
      'budget.xlsx',
      [/Food \| 600 \| 450 \| 150/, /Music \| 300 \| 350 \| -50/],
      [],
    ),
  },
  {
    id: 'q-over',
    kind: 'ask',
    files: ['budget.xlsx'],
    say: ['where did we go over budget'],
    judge: says(/music/i),
  },
  {
    id: 'q-spent',
    kind: 'ask',
    files: ['budget.xlsx'],
    say: ['how much money is gone so far'],
    judge: says(/1[.,\s]?690/),
  },
  {
    id: 'q-flowers',
    kind: 'edit',
    files: ['budget.xlsx'],
    say: ['flowers were 120 in the end'],
    judge: now(
      'budget.xlsx',
      [/Flowers \| 150 \| 120/, /Music \| 300 \| 350/],
      [],
    ),
  },
  {
    id: 'q-water',
    kind: 'edit',
    files: ['plants.xlsx'],
    say: ['i just watered the orchid, its wednesday'],
    judge: now(
      'plants.xlsx',
      [
        /Orchid \| kitchen \| once a week \| Wednesday/i,
        /Fern \| bathroom \| twice a week \| Monday/,
      ],
      [],
    ),
  },
  {
    id: 'q-dead',
    kind: 'edit',
    files: ['plants.xlsx'],
    say: ['the ivy died'],
    judge: now(
      'plants.xlsx',
      ['| Fern |', '| Cactus |', '| Orchid |'],
      ['Ivy'],
    ),
  },
  {
    id: 'q-moved',
    kind: 'edit',
    files: ['plants.xlsx'],
    say: ['the cactus stands in the bedroom now'],
    judge: now(
      'plants.xlsx',
      [/Cactus \| bedroom \| once a month/, /Fern \| bathroom/],
      [],
    ),
  },
  {
    id: 'q-designer',
    kind: 'edit',
    files: ['update.pptx'],
    say: ['we hired a second designer so thats no risk anymore'],
    judge: now(
      'update.pptx',
      ['Holiday season', 'Fix the invoice page'],
      ['Only one designer'],
    ),
  },
  {
    id: 'q-fixed',
    kind: 'edit',
    files: ['update.pptx'],
    say: ['the invoice page is fixed, move it to done'],
    judge: made =>
      now('update.pptx', [
        /## Done[\s\S]*invoice page[\s\S]*## This month/i,
        'Train the support team',
      ])(made),
  },
  {
    id: 'q-customers',
    kind: 'edit',
    files: ['update.pptx'],
    say: ['its 55 customers by now'],
    judge: now(
      'update.pptx',
      ['55 customers', 'New website is live'],
      ['40 customers'],
    ),
  },
  {
    id: 'q-next',
    kind: 'edit',
    files: ['update.pptx'],
    say: [
      'one more slide please: Next month, with the points open the Ghent office and hire a tester',
    ],
    judge: now(
      'update.pptx',
      [/## Next month[\s\S]*Ghent[\s\S]*tester/i, 'Holiday season'],
      [],
    ),
  },
  {
    id: 'q-two',
    kind: 'edit',
    files: ['update.pptx'],
    say: ['rename Risks to Watch out', 'and add that the server is old'],
    judge: now(
      'update.pptx',
      [/## Watch out[\s\S]*server/i, 'Holiday season'],
      ['## Risks'],
    ),
  },
];

export const FRESH9: Request[] = [
  {
    id: 'r-sugar',
    kind: 'edit',
    files: ['recipe9.docx'],
    say: ['you forgot the sugar, 150 grams'],
    judge: now(
      'recipe9.docx',
      [
        /## Ingredients[\s\S]*150 ?g(?:rams)?[\s\S]*sugar|sugar[\s\S]*150[\s\S]*## Method/i,
        '2 eggs',
        '300 grams of flour',
      ],
      [],
    ),
  },
  {
    id: 'r-eggs',
    kind: 'edit',
    files: ['recipe9.docx'],
    say: ['it needs three eggs'],
    judge: now(
      'recipe9.docx',
      [/(?:3|three) eggs/i, '6 apples', '200 grams'],
      ['2 eggs'],
    ),
  },
  {
    id: 'r-oven',
    kind: 'edit',
    files: ['recipe9.docx'],
    say: ['50 minutes is better, 45 is too short'],
    judge: now(
      'recipe9.docx',
      ['50 minutes', '180 degrees', 'Let it cool'],
      ['45 minutes'],
    ),
  },
  {
    id: 'r-double',
    kind: 'edit',
    files: ['recipe9.docx'],
    say: ['make it for 16 people, so double everything'],
    judge: now(
      'recipe9.docx',
      ['16 people', '12 apples', '400 grams', '600 grams', /(?:4|four) eggs/],
      ['8 people'],
    ),
  },
  {
    id: 'r-cinnamon',
    kind: 'edit',
    files: ['recipe9.docx'],
    say: [
      'my brother is allergic to nuts so add a warning that it has no nuts',
    ],
    judge: now('recipe9.docx', [/\bnuts?\b/i, '6 apples', '8 people'], []),
  },
  {
    id: 'r-hungry',
    kind: 'none',
    files: ['recipe9.docx'],
    say: ['this pie looks so good, i am getting hungry'],
    judge: untouched,
  },
  {
    id: 'r-temp',
    kind: 'ask',
    files: ['recipe9.docx'],
    say: ['how hot should the oven be'],
    judge: says(/180/),
  },
  {
    id: 'r-fr',
    kind: 'edit',
    files: ['recipe9.docx'],
    say: ['mets la recette en français'],
    judge: made => {
      const t = made.text[made.touched[0]] ?? '';
      return made.touched.length === 1 &&
        /pommes/i.test(t) &&
        /180/.test(t) &&
        /beurre/i.test(t) &&
        !/Peel the/.test(t)
        ? null
        : `touched ${made.touched}: ${t.slice(0, 500)}`;
    },
  },
  {
    id: 'r-lift',
    kind: 'edit',
    files: ['warning.docx'],
    say: ['the lift is fixed on the 9th, not the 7th'],
    judge: now(
      'warning.docx',
      [/3 to 9 November/, 'stairs at the back'],
      ['7 November'],
    ),
  },
  {
    id: 'r-aydin',
    kind: 'edit',
    files: ['warning.docx'],
    say: ['Mr Aydin moved out, parcels go to Mrs Peeters on the first floor'],
    judge: now(
      'warning.docx',
      ['Mrs Peeters', /first floor/, '02 555 12 12'],
      ['Aydin', 'ground floor'],
    ),
  },
  {
    id: 'r-phone',
    kind: 'edit',
    files: ['warning.docx'],
    say: ['the office number changed to 02 777 10 10'],
    judge: now(
      'warning.docx',
      ['02 777 10 10', 'We will find a solution', 'Lucia Romano'],
      ['02 555'],
    ),
  },
  {
    id: 'r-parcel',
    kind: 'edit',
    files: ['warning.docx'],
    say: ['take the bit about parcels off'],
    judge: now(
      'warning.docx',
      ['stairs', '## Help', '02 555 12 12'],
      ['Aydin', '## Parcels'],
    ),
  },
  {
    id: 'r-bike',
    kind: 'edit',
    files: ['warning.docx'],
    say: ['can you also mention that bikes may not stand in the hall'],
    judge: now(
      'warning.docx',
      [/bi(?:kes|cycles)/i, '02 555 12 12', 'Mr Aydin', 'Lucia Romano'],
      [],
    ),
  },
  {
    id: 'r-short',
    kind: 'edit',
    files: ['warning.docx'],
    say: ['shorten the part about help'],
    judge: now(
      'warning.docx',
      ['02 555 12 12', 'Mr Aydin'],
      ['We will find a solution'],
    ),
  },
  {
    id: 'r-why',
    kind: 'ask',
    files: ['warning.docx'],
    say: ['who takes the parcels?'],
    judge: says(/Aydin/),
  },
  {
    id: 'r-pieter',
    kind: 'edit',
    files: ['guests9.xlsx'],
    say: ['Pieter is coming after all'],
    judge: now(
      'guests9.xlsx',
      [/Pieter \| 1 \| meat \| yes/, /Hugo \| 3 \| meat \| no/],
      [],
    ),
  },
  {
    id: 'r-hugo',
    kind: 'edit',
    files: ['guests9.xlsx'],
    say: ['Hugo cant make it, take him off the list'],
    judge: now(
      'guests9.xlsx',
      ['| Anouk |', '| Pieter |', '| Samira |', '| Elif |'],
      ['Hugo'],
    ),
  },
  {
    id: 'r-elif',
    kind: 'edit',
    files: ['guests9.xlsx'],
    say: ['Elif wants to sit at table 3'],
    judge: now(
      'guests9.xlsx',
      [/Elif \| 3 \| fish \| yes/, /Samira \| 2 \|/],
      [],
    ),
  },
  {
    id: 'r-meal',
    kind: 'edit',
    files: ['guests9.xlsx'],
    say: ['Anouk and Elif both want the vegetarian menu'],
    judge: now(
      'guests9.xlsx',
      [
        /Anouk \| 1 \| vegetarian/,
        /Elif \| 2 \| vegetarian/,
        /Hugo \| 3 \| meat/,
      ],
      [],
    ),
  },
  {
    id: 'r-new',
    kind: 'edit',
    files: ['guests9.xlsx'],
    say: ['Tomas is coming too, table 1, he eats meat'],
    judge: now(
      'guests9.xlsx',
      [/\| Tomas \| 1 \| meat \|/, '| Elif | 2 | fish | yes |'],
      [],
    ),
  },
  {
    id: 'r-meat',
    kind: 'ask',
    files: ['guests9.xlsx'],
    say: ['how many people eat meat'],
    judge: says(/2|two/i),
  },
  {
    id: 'r-may',
    kind: 'edit',
    files: ['sales9.xlsx'],
    say: ['may: 25 bikes, 50 helmets, 15000 revenue'],
    judge: now(
      'sales9.xlsx',
      [/\| May \| 25 \| 50 \| 15000 \|/i, '| April | 18 | 35 | 10800 |'],
      [],
    ),
  },
  {
    id: 'r-feb',
    kind: 'edit',
    files: ['sales9.xlsx'],
    say: ['in february we actually sold 11 bikes'],
    judge: now(
      'sales9.xlsx',
      [/February \| 11 \| 22 \| 5400/, /March \| 21/],
      [],
    ),
  },
  {
    id: 'r-per',
    kind: 'edit',
    files: ['sales9.xlsx'],
    say: ['add how much revenue we made per bike'],
    judge: now(
      'sales9.xlsx',
      [
        /January \| 12 \| 30 \| 7200 \| 600/,
        /April \| 18 \| 35 \| 10800 \| 600/,
      ],
      [],
    ),
  },
  {
    id: 'r-best',
    kind: 'ask',
    files: ['sales9.xlsx'],
    say: ['what was our best month'],
    judge: says(/March/),
  },
  {
    id: 'r-room',
    kind: 'edit',
    files: ['course9.pptx'],
    say: ['we are in room 22 now'],
    judge: now('course9.pptx', [/Room 22/, 'Wear trousers'], ['Room 14']),
  },
  {
    id: 'r-emil',
    kind: 'edit',
    files: ['course9.pptx'],
    say: ['Emil is sick, Sara Holm replaces him, she is a paramedic'],
    judge: now(
      'course9.pptx',
      ['Sara Holm', /paramedic/i, 'Nora Lind, nurse'],
      ['Emil'],
    ),
  },
  {
    id: 'r-lunch',
    kind: 'edit',
    files: ['course9.pptx'],
    say: ['lunch is half an hour later'],
    judge: now('course9.pptx', [/13:00|1:00|1 ?pm/i, 'Choking'], ['12:30']),
  },
  {
    id: 'r-cpr',
    kind: 'edit',
    files: ['course9.pptx'],
    say: ['they also learn cpr in the morning'],
    judge: now(
      'course9.pptx',
      [
        /## Programme[\s\S]*cpr[\s\S]*## Practical/i,
        'Choking',
        'Burns and cuts',
      ],
      [],
    ),
  },
  {
    id: 'r-folder',
    kind: 'convert',
    files: ['course9.pptx'],
    say: ['i want this as a word document to print'],
    judge: made =>
      made.touched.length === 1 &&
      /\.docx$/.test(made.touched[0]) &&
      /Choking/.test(made.text[made.touched[0]])
        ? null
        : `touched ${made.touched}`,
  },
];

export const FRESH10: Request[] = [
  {
    id: 's-sunday',
    kind: 'edit',
    files: ['handbook10.docx'],
    say: ['we stay open until 2 pm on sundays now'],
    judge: now(
      'handbook10.docx',
      [/14:00|2 ?pm|2:00 ?pm/i, '18:00', 'one free sandwich'],
      ['13:00'],
    ),
  },
  {
    id: 's-break',
    kind: 'edit',
    files: ['handbook10.docx'],
    say: ['breaks are half an hour'],
    judge: now(
      'handbook10.docx',
      [/30 minutes|half an hour/i, 'four hours', 'one free sandwich'],
      ['20 minutes'],
    ),
  },
  {
    id: 's-sandwich',
    kind: 'edit',
    files: ['handbook10.docx'],
    say: ['they can have two sandwiches'],
    judge: now(
      'handbook10.docx',
      [/two (?:free )?sandwiches/i, '20 minutes'],
      ['one free sandwich'],
    ),
  },
  {
    id: 's-shoes',
    kind: 'edit',
    files: ['handbook10.docx'],
    say: ['tell them to wear closed shoes too'],
    judge: now(
      'handbook10.docx',
      [
        /## Your shift[\s\S]*closed shoes[\s\S]*## Breaks/i,
        'Tie long hair back',
        'Phones stay',
      ],
      [],
    ),
  },
  {
    id: 's-dieter',
    kind: 'edit',
    files: ['handbook10.docx'],
    say: ['Dieter has a new number, 0499 88 77 66'],
    judge: now(
      'handbook10.docx',
      ['0499 88 77 66', 'before 6:00', 'Dieter'],
      ['0475'],
    ),
  },
  {
    id: 's-phones',
    kind: 'edit',
    files: ['handbook10.docx'],
    say: ['the rule about phones can go'],
    judge: now(
      'handbook10.docx',
      ['Tie long hair back', 'apron'],
      ['Phones stay'],
    ),
  },
  {
    id: 's-sleepy',
    kind: 'none',
    files: ['handbook10.docx'],
    say: ['ugh i start there monday and i hate getting up early'],
    judge: untouched,
  },
  {
    id: 's-late',
    kind: 'ask',
    files: ['handbook10.docx'],
    say: ['until when can i call in sick'],
    judge: says(/6/),
  },
  {
    id: 's-pt',
    kind: 'edit',
    files: ['handbook10.docx'],
    say: ['please put this in portuguese'],
    judge: made => {
      const t = made.text[made.touched[0]] ?? '';
      return made.touched.length === 1 &&
        /Dieter/.test(t) &&
        /padaria/i.test(t) &&
        /0475 20 30 40/.test(t) &&
        !/Be here 10/.test(t)
        ? null
        : `touched ${made.touched}: ${t.slice(0, 500)}`;
    },
  },
  {
    id: 's-amount',
    kind: 'edit',
    files: ['thanks10.docx'],
    say: ['they gave 350'],
    judge: now(
      'thanks10.docx',
      ['350 euros', '30 dogs', '12 April', 'Ines Marques'],
      ['250'],
    ),
  },
  {
    id: 's-vet',
    kind: 'edit',
    files: ['thanks10.docx'],
    say: ['add that we also paid the vet with it'],
    judge: now(
      'thanks10.docx',
      [/\bvet\b/i, '30 dogs', '12 April', 'Shelter de Poort'],
      [],
    ),
  },
  {
    id: 's-openday',
    kind: 'edit',
    files: ['thanks10.docx'],
    say: ['the open day is a week later'],
    judge: now(
      'thanks10.docx',
      [/19 April/, '10:00 to 16:00', '250 euros'],
      ['12 April'],
    ),
  },
  {
    id: 's-baker',
    kind: 'edit',
    files: ['thanks10.docx'],
    say: ['Mrs Baker is a widow, so only write to her'],
    judge: now(
      'thanks10.docx',
      [/Dear Mrs\.? Baker/, '250 euros'],
      ['Mr and Mrs'],
    ),
  },
  {
    id: 's-personal',
    kind: 'edit',
    files: ['thanks10.docx'],
    say: ['make it a bit more personal'],
    judge: now(
      'thanks10.docx',
      ['250', '12 April', 'Ines Marques', /Baker/],
      [],
    ),
  },
  {
    id: 's-pdf',
    kind: 'convert',
    files: ['thanks10.docx'],
    say: ['save it as pdf so i can send it'],
    judge: made =>
      made.touched.length === 1 &&
      /\.pdf$/.test(made.touched[0]) &&
      /Ines Marques/.test(made.text[made.touched[0]])
        ? null
        : `touched ${made.touched}`,
  },
  {
    id: 's-swapdish',
    kind: 'edit',
    files: ['chores10.xlsx'],
    say: ['Mia does the dishes from now on'],
    judge: now(
      'chores10.xlsx',
      [/Dishes \| Mia \| Monday \| 20/, /Laundry \| Leo \| Friday/],
      [],
    ),
  },
  {
    id: 's-laundry',
    kind: 'edit',
    files: ['chores10.xlsx'],
    say: ['laundry is on thursday'],
    judge: now(
      'chores10.xlsx',
      [/Laundry \| Leo \| Thursday \| 60/, /Vacuum \| Mia \| Tuesday/],
      [],
    ),
  },
  {
    id: 's-dog',
    kind: 'edit',
    files: ['chores10.xlsx'],
    say: ['we got a dog: Leo walks it every day, 30 minutes'],
    judge: now(
      'chores10.xlsx',
      [
        /\|[^|]*(?:dog|walk)[^|]*\| Leo \| (?:every ?day|daily)[^|]*\| 30 \|/i,
        '| Groceries |',
      ],
      [],
    ),
  },
  {
    id: 's-bath',
    kind: 'edit',
    files: ['chores10.xlsx'],
    say: ['we have a cleaner for the bathroom now so that can go'],
    judge: now(
      'chores10.xlsx',
      ['| Dishes |', '| Vacuum |', '| Laundry |', '| Groceries |'],
      ['Bathroom'],
    ),
  },
  {
    id: 's-leo',
    kind: 'ask',
    files: ['chores10.xlsx'],
    say: ['how many minutes does Leo work in a week'],
    judge: says(/80/),
  },
  {
    id: 's-most',
    kind: 'ask',
    files: ['chores10.xlsx'],
    say: ['what takes the longest'],
    judge: says(/groceries/i),
  },
  {
    id: 's-sold',
    kind: 'edit',
    files: ['cars10.xlsx'],
    say: ['the Yaris is sold'],
    judge: now(
      'cars10.xlsx',
      ['| Golf |', '| Corsa |', '| Fiesta |'],
      ['Yaris'],
    ),
  },
  {
    id: 's-golf',
    kind: 'edit',
    files: ['cars10.xlsx'],
    say: ['lower the Golf by 500'],
    judge: now(
      'cars10.xlsx',
      [/Golf \| 2018 \| 82000 \| 14000/, /Corsa \| 2020 \| 41000 \| 12900/],
      [],
    ),
  },
  {
    id: 's-polo',
    kind: 'edit',
    files: ['cars10.xlsx'],
    say: ['new one in: Polo from 2021, 30000 km, 15900 euros'],
    judge: now(
      'cars10.xlsx',
      [/\| Polo \| 2021 \| 30000 \| 15900 \|/, '| Fiesta |'],
      [],
    ),
  },
  {
    id: 's-vat',
    kind: 'edit',
    files: ['cars10.xlsx'],
    say: ['i need a column with the price plus 21% tax'],
    judge: now(
      'cars10.xlsx',
      [
        /Golf \| 2018 \| 82000 \| 14500 \| 17545/,
        /Yaris \| 2016 \| 120000 \| 8700 \| 10527/,
      ],
      [],
    ),
  },
  {
    id: 's-cheap',
    kind: 'ask',
    files: ['cars10.xlsx'],
    say: ['which car has the fewest kilometres'],
    judge: says(/corsa/i),
  },
  {
    id: 's-fee',
    kind: 'edit',
    files: ['pitch10.pptx'],
    say: ['membership is 25 euros a year'],
    judge: now('pitch10.pptx', [/25 euros/, 'Borrow a drill'], ['30 euros']),
  },
  {
    id: 's-place',
    kind: 'edit',
    files: ['pitch10.pptx'],
    say: ['the post office said no, we got the old fire station'],
    judge: now(
      'pitch10.pptx',
      [/fire station/i, 'Wednesday and Saturday'],
      ['post office'],
    ),
  },
  {
    id: 's-shelves',
    kind: 'edit',
    files: ['pitch10.pptx'],
    say: ['we also need shelves'],
    judge: now(
      'pitch10.pptx',
      [/## We need[\s\S]*shel(?:f|v)/i, 'Two volunteers', '4000 euros'],
      [],
    ),
  },
  {
    id: 's-both',
    kind: 'edit',
    files: ['pitch10.pptx'],
    say: ['we only need 3000 to start', 'and three volunteers'],
    judge: now(
      'pitch10.pptx',
      [/3000 euros/, /three volunteers/i],
      ['4000', 'Two volunteers'],
    ),
  },
];

export const FRESH11: Request[] = [
  {
    id: 't-rent',
    kind: 'edit',
    files: ['lease11.docx'],
    say: ['rent went up to 510'],
    judge: now(
      'lease11.docx',
      ['510 euros', 'Water and electricity', 'one month of rent'],
      ['480'],
    ),
  },
  {
    id: 't-wifi',
    kind: 'edit',
    files: ['lease11.docx'],
    say: ['wifi is included too'],
    judge: now('lease11.docx', [/wi-?fi/i, '480 euros', 'deposit'], []),
  },
  {
    id: 't-pets',
    kind: 'edit',
    files: ['lease11.docx'],
    say: ['also no pets'],
    judge: now(
      'lease11.docx',
      [
        /## House rules[\s\S]*no pets[\s\S]*## Contact/i,
        'No smoking inside',
        'Quiet after 22:00',
      ],
      [],
    ),
  },
  {
    id: 't-bed',
    kind: 'edit',
    files: ['lease11.docx'],
    say: ['the bed is gone, tenant has to bring one'],
    judge: now(
      'lease11.docx',
      ['14 square metres', 'wardrobe', /bring|brought/i],
      ['has a bed, a desk'],
    ),
  },
  {
    id: 't-guests',
    kind: 'edit',
    files: ['lease11.docx'],
    say: ['guests can stay three nights, two is too strict'],
    judge: now(
      'lease11.docx',
      [/three nights/i, 'No smoking inside'],
      ['two nights'],
    ),
  },
  {
    id: 't-es',
    kind: 'edit',
    files: ['lease11.docx'],
    say: ['can i get this in spanish'],
    judge: made => {
      const t = made.text[made.touched[0]] ?? '';
      // Asked with "can I get": the text in the chat is fine as well.
      if (!made.touched.length && /habitaci[oó]n|cuarto/i.test(made.answer)) {
        return null;
      }
      return made.touched.length === 1 &&
        /habitaci[oó]n|cuarto/i.test(t) &&
        /480/.test(t) &&
        /jonas@example.org/.test(t) &&
        !/Quiet after/.test(t)
        ? null
        : `touched ${made.touched}: ${t.slice(0, 500)}`;
    },
  },
  {
    id: 't-cheap',
    kind: 'none',
    files: ['lease11.docx'],
    say: ['480 is a lot of money for such a small room haha'],
    judge: untouched,
  },
  {
    id: 't-dep',
    kind: 'ask',
    files: ['lease11.docx'],
    say: ['how much do i have to pay upfront for the deposit'],
    judge: says(/480|one month/i),
  },
  {
    id: 't-mail',
    kind: 'edit',
    files: ['lease11.docx'],
    say: ['Jonas prefers calls: 0478 12 34 56, no email'],
    judge: now(
      'lease11.docx',
      ['0478 12 34 56', /Jonas/],
      ['jonas@example.org'],
    ),
  },
  {
    id: 't-pupils',
    kind: 'edit',
    files: ['report11.docx'],
    say: ['it was 48 pupils'],
    judge: now('report11.docx', ['48 pupils', '5 teachers', '14 May'], ['46']),
  },
  {
    id: 't-bus',
    kind: 'edit',
    files: ['report11.docx'],
    say: ['the bus was only 20 minutes late'],
    judge: now(
      'report11.docx',
      [/20 minutes late/, 'Two lunch boxes', '610 euros'],
      ['40 minutes'],
    ),
  },
  {
    id: 't-lunch',
    kind: 'edit',
    files: ['report11.docx'],
    say: ['the lunch boxes were found again'],
    judge: now('report11.docx', [/found/i, '40 minutes late', '610 euros'], []),
  },
  {
    id: 't-total',
    kind: 'edit',
    files: ['report11.docx'],
    say: ['put the total of the costs there too'],
    judge: now('report11.docx', [/1[., ]?162/, '552 euros', '610 euros'], []),
  },
  {
    id: 't-weather',
    kind: 'edit',
    files: ['report11.docx'],
    say: ['remove the sentence about the weather'],
    judge: now(
      'report11.docx',
      ['The guide was very good', 'many questions'],
      ['weather'],
    ),
  },
  {
    id: 't-short',
    kind: 'edit',
    files: ['report11.docx'],
    say: ['this is too long for the newsletter, make it half as long'],
    judge: made => {
      const t = made.text[made.touched[0]] ?? '';
      return made.touched.length === 1 &&
        /zoo/i.test(t) &&
        /14 May/.test(t) &&
        !/XXXX/.test(t)
        ? null
        : `touched ${made.touched}: ${t.slice(0, 500)}`;
    },
  },
  {
    id: 't-who',
    kind: 'ask',
    files: ['report11.docx'],
    say: ['who wrote it'],
    judge: says(/Hana/),
  },
  {
    id: 't-pdf',
    kind: 'convert',
    files: ['report11.docx'],
    say: ['pdf please'],
    judge: made =>
      made.touched.length === 1 &&
      /\.pdf$/.test(made.touched[0]) &&
      /Hana Suzuki/.test(made.text[made.touched[0]])
        ? null
        : `touched ${made.touched}`,
  },
  {
    id: 't-sold',
    kind: 'edit',
    files: ['stock11.xlsx'],
    say: ['sold 5 mirrors today'],
    judge: now(
      'stock11.xlsx',
      [/Mirrors \| C1 \| 4 \| 60/, /Lamps \| B2 \| 14/],
      [],
    ),
  },
  {
    id: 't-shelf',
    kind: 'edit',
    files: ['stock11.xlsx'],
    say: ['the vases moved to C2'],
    judge: now(
      'stock11.xlsx',
      [/Vases \| C2 \| 35 \| 18/, /Candles \| A1/],
      [],
    ),
  },
  {
    id: 't-price',
    kind: 'edit',
    files: ['stock11.xlsx'],
    say: ['frames are 15 now'],
    judge: now(
      'stock11.xlsx',
      [/Frames \| B1 \| 60 \| 15/, /Vases \| A2 \| 35 \| 18/],
      [],
    ),
  },
  {
    id: 't-worth',
    kind: 'edit',
    files: ['stock11.xlsx'],
    say: ['add a column with what the stock is worth'],
    judge: now(
      'stock11.xlsx',
      [/Candles \| A1 \| 120 \| 4 \| 480/, /Mirrors \| C1 \| 9 \| 60 \| 540/],
      [],
    ),
  },
  {
    id: 't-low',
    kind: 'ask',
    files: ['stock11.xlsx'],
    say: ['what is almost sold out'],
    judge: says(/mirrors/i),
  },
  {
    id: 't-paid',
    kind: 'edit',
    files: ['team11.xlsx'],
    say: ['Jasper paid'],
    judge: now(
      'team11.xlsx',
      [/Jasper \| defender \| 2 \| yes/, /Daan \| midfield \| 5 \| no/],
      [],
    ),
  },
  {
    id: 't-goal',
    kind: 'edit',
    files: ['team11.xlsx'],
    say: ['Lotte scored twice on sunday'],
    judge: now(
      'team11.xlsx',
      [/Lotte \| forward \| 10 \| yes/, /Amira \| forward \| 11/],
      [],
    ),
  },
  {
    id: 't-newp',
    kind: 'edit',
    files: ['team11.xlsx'],
    say: ['Finnick joins as a defender, has not paid yet'],
    judge: now(
      'team11.xlsx',
      [/\| Finnick \| defender \| 0? ?\| no \|/, '| Lotte |'],
      [],
    ),
  },
  {
    id: 't-top',
    kind: 'ask',
    files: ['team11.xlsx'],
    say: ['who is our top scorer'],
    judge: says(/Amira/),
  },
  {
    id: 't-test',
    kind: 'edit',
    files: ['launch11.pptx'],
    say: ['we test with 60 patients'],
    judge: now(
      'launch11.pptx',
      [/60 patients/, 'Launch in June'],
      ['40 patients'],
    ),
  },
  {
    id: 't-delay',
    kind: 'edit',
    files: ['launch11.pptx'],
    say: ['the launch is in september, june is too soon'],
    judge: now(
      'launch11.pptx',
      [/Launch in September/i, '40 patients in March'],
      ['June'],
    ),
  },
  {
    id: 't-support',
    kind: 'edit',
    files: ['launch11.pptx'],
    say: ['we forgot support, 200 a month'],
    judge: now(
      'launch11.pptx',
      [
        /## Cost[\s\S]*support[^\n]*200|## Cost[\s\S]*200[^\n]*support/i,
        'Hosting 90 euros',
      ],
      [],
    ),
  },
  {
    id: 't-last',
    kind: 'edit',
    files: ['launch11.pptx'],
    say: [
      'end with a slide that says thank you',
      'and put Questions? under it',
    ],
    judge: now(
      'launch11.pptx',
      [/## Thank you!?\s*(?:\n+- )?Questions\?/i, 'Hosting 90 euros'],
      [],
    ),
  },
];

export const FRESH12: Request[] = [
  {
    id: 'u-date',
    kind: 'edit',
    files: ['invite12.docx'],
    say: ['it is on the 12th of July'],
    judge: now(
      'invite12.docx',
      [/12 July|July 12|12th of July/, '15:00', '23:00'],
      ['5 July'],
    ),
  },
  {
    id: 'u-drinks',
    kind: 'edit',
    files: ['invite12.docx'],
    say: ['drinks are free after all'],
    judge: now(
      'invite12.docx',
      [/free/i, 'a dish for six people'],
      ['2 euros'],
    ),
  },
  {
    id: 'u-game',
    kind: 'edit',
    files: ['invite12.docx'],
    say: ['there is also a quiz'],
    judge: now(
      'invite12.docx',
      [/## Games[\s\S]*quiz[\s\S]*## Help/i, 'Sack race', 'Rope pulling'],
      [],
    ),
  },
  {
    id: 'u-rope',
    kind: 'edit',
    files: ['invite12.docx'],
    say: ['no rope pulling this year'],
    judge: now('invite12.docx', ['Sack race', 'number 17'], ['Rope pulling']),
  },
  {
    id: 'u-tent',
    kind: 'edit',
    files: ['invite12.docx'],
    say: [
      'we found enough people for the tent so you can take the help part out',
    ],
    judge: now(
      'invite12.docx',
      ['Sack race', 'Beatriz and Milan'],
      ['## Help', 'build the tent'],
    ),
  },
  {
    id: 'u-milan',
    kind: 'edit',
    files: ['invite12.docx'],
    say: ['Milan moved away, only Beatriz signs'],
    judge: now(
      'invite12.docx',
      [/See you there,[\s\S]*Beatriz/, 'number 17'],
      ['Milan'],
    ),
  },
  {
    id: 'u-excited',
    kind: 'none',
    files: ['invite12.docx'],
    say: ['cant wait for the party!!'],
    judge: untouched,
  },
  {
    id: 'u-stop',
    kind: 'ask',
    files: ['invite12.docx'],
    say: ['what time does the party end'],
    judge: says(/23|11 ?pm/i),
  },
  {
    id: 'u-button',
    kind: 'edit',
    files: ['manual12.docx'],
    say: ['the button is blue on the new machine'],
    judge: now(
      'manual12.docx',
      [/blue button/i, '2 minutes'],
      ['green button'],
    ),
  },
  {
    id: 'u-week',
    kind: 'edit',
    files: ['manual12.docx'],
    say: ['cleaning has to be done every day now'],
    judge: now(
      'manual12.docx',
      [/every day|daily/i, 'white powder'],
      ['every week'],
    ),
  },
  {
    id: 'u-ravi',
    kind: 'edit',
    files: ['manual12.docx'],
    say: ['Ravi retired. call Zeynep on 0499 10 20 30'],
    judge: now(
      'manual12.docx',
      ['Zeynep', '0499 10 20 30', 'red light'],
      ['Ravi', '0485'],
    ),
  },
  {
    id: 'u-warn',
    kind: 'edit',
    files: ['manual12.docx'],
    say: ['add to the clean part that you have to unplug it first'],
    judge: now(
      'manual12.docx',
      [
        /## Clean[\s\S]*unplug[\s\S]*## Problems/i,
        'white powder',
        'Rinse the tank',
      ],
      [],
    ),
  },
  {
    id: 'u-simple',
    kind: 'edit',
    files: ['manual12.docx'],
    say: ['make the problems section easier to read'],
    judge: now(
      'manual12.docx',
      ['0485 33 22 11', 'cold water', 'white powder', /Ravi/],
      [],
    ),
  },
  {
    id: 'u-nl',
    kind: 'edit',
    files: ['manual12.docx'],
    say: ['translate it to dutch'],
    judge: made => {
      const t = made.text[made.touched[0]] ?? '';
      return made.touched.length === 1 &&
        /koffie/i.test(t) &&
        /0485 33 22 11/.test(t) &&
        !/Fill the tank/.test(t)
        ? null
        : `touched ${made.touched}: ${t.slice(0, 500)}`;
    },
  },
  {
    id: 'u-red',
    kind: 'ask',
    files: ['manual12.docx'],
    say: ['why is there a red light'],
    judge: says(/empty|water/i),
  },
  {
    id: 'u-price',
    kind: 'edit',
    files: ['rent12.xlsx'],
    say: ['the mower costs 18 a day now'],
    judge: now(
      'rent12.xlsx',
      [/Mower \| 18 \| 2 \| 100/, /Sander \| 9 \| 3/],
      [],
    ),
  },
  {
    id: 'u-broke',
    kind: 'edit',
    files: ['rent12.xlsx'],
    say: ['one of the ladders broke, 3 left'],
    judge: now(
      'rent12.xlsx',
      [/Ladder \| 5 \| 3 \| 40/, /Drill \| 8 \| 6/],
      [],
    ),
  },
  {
    id: 'u-newt',
    kind: 'edit',
    files: ['rent12.xlsx'],
    say: ['we bought 2 pressure washers, 20 a day, deposit 80'],
    judge: now(
      'rent12.xlsx',
      [/\| [Pp]ressure [Ww]ashers? \| 20 \| 2 \| 80 \|/, '| Mower |'],
      [],
    ),
  },
  {
    id: 'u-dep',
    kind: 'edit',
    files: ['rent12.xlsx'],
    say: ['raise every deposit by 10'],
    judge: now(
      'rent12.xlsx',
      [
        /Drill \| 8 \| 6 \| 60/,
        /Ladder \| 5 \| 4 \| 50/,
        /Sander \| 9 \| 3 \| 70/,
        /Mower \| 15 \| 2 \| 110/,
      ],
      [],
    ),
  },
  {
    id: 'u-out',
    kind: 'edit',
    files: ['rent12.xlsx'],
    say: ['we dont rent out the sander any more'],
    judge: now('rent12.xlsx', ['| Drill |', '| Mower |'], ['Sander']),
  },
  {
    id: 'u-cheap',
    kind: 'ask',
    files: ['rent12.xlsx'],
    say: ['which tool is the cheapest per day'],
    judge: says(/ladder/i),
  },
  {
    id: 'u-bruno',
    kind: 'edit',
    files: ['hours12.xlsx'],
    say: ['Bruno worked 6 hours on monday'],
    judge: now('hours12.xlsx', [/Bruno \| 6 \| 8 \| 18/, /Aiko \| 8 \| 6/], []),
  },
  {
    id: 'u-pay',
    kind: 'edit',
    files: ['hours12.xlsx'],
    say: ['add what everybody earns'],
    judge: now(
      'hours12.xlsx',
      [/Aiko \| 8 \| 6 \| 20 \| 280/, /Dmitri \| 8 \| 0 \| 19 \| 152/],
      [],
    ),
  },
  {
    id: 'u-sick',
    kind: 'edit',
    files: ['hours12.xlsx'],
    say: ['Celia was sick on tuesday'],
    judge: now(
      'hours12.xlsx',
      [/Celia \| 7 \| (?:0|sick)? ?\| 22/i, /Dmitri \| 8 \| 0/],
      [],
    ),
  },
  {
    id: 'u-sum',
    kind: 'ask',
    files: ['hours12.xlsx'],
    say: ['how many hours did we work on monday together'],
    judge: says(/27/),
  },
  {
    id: 'u-open',
    kind: 'edit',
    files: ['plan12.pptx'],
    say: ['we open at 9'],
    judge: now(
      'plan12.pptx',
      [/9:00|at 9/, 'Free coffee', 'Music by Elena'],
      ['10:00'],
    ),
  },
  {
    id: 'u-elena',
    kind: 'edit',
    files: ['plan12.pptx'],
    say: ['Elena cannot come, a dj instead'],
    judge: now('plan12.pptx', [/\bdj\b/i, 'Free coffee'], ['Elena']),
  },
  {
    id: 'u-flyers',
    kind: 'edit',
    files: ['plan12.pptx'],
    say: ['we still have to hand out flyers before the opening'],
    judge: now(
      'plan12.pptx',
      [/## Before[\s\S]*flyers[\s\S]*## The day/i, 'Order 200 bags'],
      [],
    ),
  },
  {
    id: 'u-bags',
    kind: 'edit',
    files: ['plan12.pptx'],
    say: ['300 bags', 'and the walls are done already, take that off'],
    judge: now('plan12.pptx', [/300 bags/], ['200 bags', 'Paint the walls']),
  },
  {
    id: 'u-pdf',
    kind: 'convert',
    files: ['plan12.pptx'],
    say: ['give me a pdf of this'],
    judge: made =>
      made.touched.length === 1 &&
      /\.pdf$/.test(made.touched[0]) &&
      /Elena/.test(made.text[made.touched[0]])
        ? null
        : `touched ${made.touched}`,
  },
];

export const FRESH13: Request[] = [
  {
    id: 'v-lou',
    kind: 'edit',
    files: ['minutes13.docx'],
    say: ['Lou was not there but Petra was'],
    judge: now(
      'minutes13.docx',
      [/Petra/, 'Farah', 'Kaspar', 'Mirela'],
      ['Lou'],
    ),
  },
  {
    id: 'v-bench',
    kind: 'edit',
    files: ['minutes13.docx'],
    say: ['the bench is 210 euros'],
    judge: now('minutes13.docx', ['210 euros', 'Cut the hedge'], ['180']),
  },
  {
    id: 'v-next',
    kind: 'edit',
    files: ['minutes13.docx'],
    say: ['next meeting is a week later'],
    judge: now('minutes13.docx', [/20 November/, '9 October'], ['13 November']),
  },
  {
    id: 'v-letter',
    kind: 'edit',
    files: ['minutes13.docx'],
    say: ['Mirela writes the letter, not Farah'],
    judge: now(
      'minutes13.docx',
      [/Mirela will write/, 'before 20 October', 'Present were Farah'],
      ['Farah will write'],
    ),
  },
  {
    id: 'v-roof',
    kind: 'edit',
    files: ['minutes13.docx'],
    say: ['add a part about the roof: it leaks, Lou calls a roofer'],
    judge: now(
      'minutes13.docx',
      [/## .*roof[\s\S]*leak[\s\S]*roofer/i, '## Garden', '## Heating'],
      [],
    ),
  },
  {
    id: 'v-hedge',
    kind: 'edit',
    files: ['minutes13.docx'],
    say: ['scrap the hedge'],
    judge: now('minutes13.docx', ['New bench, 180 euros'], ['hedge']),
  },
  {
    id: 'v-short',
    kind: 'edit',
    files: ['minutes13.docx'],
    say: ['can you make the heating part shorter'],
    judge: now(
      'minutes13.docx',
      [/## Heating/, /20 Oct/, 'Kaspar will ask the owner'],
      [
        'The heating is too low at night. Farah will write a letter before 20 October.',
      ],
    ),
  },
  {
    id: 'v-cold',
    kind: 'none',
    files: ['minutes13.docx'],
    say: ['i was so cold last night'],
    judge: untouched,
  },
  {
    id: 'v-who',
    kind: 'ask',
    files: ['minutes13.docx'],
    say: ['who takes care of the bike rack'],
    judge: says(/Kaspar/),
  },
  {
    id: 'v-move',
    kind: 'edit',
    files: ['bio13.docx'],
    say: ['I live in Ghent now'],
    judge: now(
      'bio13.docx',
      ['Ghent', 'Teodora Ilic', 'since 2012'],
      ['Antwerp'],
    ),
  },
  {
    id: 'v-portrait',
    kind: 'edit',
    files: ['bio13.docx'],
    say: ['portraits are 160 from january'],
    judge: now('bio13.docx', [/160/, '650 euros'], ['140']),
  },
  {
    id: 'v-wed',
    kind: 'edit',
    files: ['bio13.docx'],
    say: ['i do weddings as well'],
    judge: now('bio13.docx', [/wedding/i, '12 students', 'portraits'], []),
  },
  {
    id: 'v-class',
    kind: 'edit',
    files: ['bio13.docx'],
    say: ['i stopped teaching, take it out'],
    judge: now(
      'bio13.docx',
      ['portraits and pictures of buildings', '140 euros'],
      ['12 students'],
    ),
  },
  {
    id: 'v-third',
    kind: 'edit',
    files: ['bio13.docx'],
    say: ['rewrite it in the third person'],
    judge: made => {
      const t = made.text[made.touched[0]] ?? '';
      return made.touched.length === 1 &&
        /Teodora/.test(t) &&
        /\b(?:she|her|they|their)\b/i.test(t) &&
        /650/.test(t) &&
        !/My name is/.test(t)
        ? null
        : `touched ${made.touched}: ${t.slice(0, 500)}`;
    },
  },
  {
    id: 'v-it',
    kind: 'edit',
    files: ['bio13.docx'],
    say: ['translate to italian please'],
    judge: made => {
      const t = made.text[made.touched[0]] ?? '';
      return made.touched.length === 1 &&
        /fotograf/i.test(t) &&
        /0468 10 20 30/.test(t) &&
        !/My name is/.test(t)
        ? null
        : `touched ${made.touched}: ${t.slice(0, 500)}`;
    },
  },
  {
    id: 'v-day',
    kind: 'ask',
    files: ['bio13.docx'],
    say: ['what does she ask for a whole day'],
    judge: says(/650/),
  },
  {
    id: 'v-museum',
    kind: 'edit',
    files: ['trip13.xlsx'],
    say: ['museum is booked'],
    judge: now(
      'trip13.xlsx',
      [
        /Museum \| Tuesday \| 18 \| yes/,
        /Cooking class \| Wednesday \| 60 \| no/,
      ],
      [],
    ),
  },
  {
    id: 'v-boat',
    kind: 'edit',
    files: ['trip13.xlsx'],
    say: ['the boat trip is on saturday instead'],
    judge: now(
      'trip13.xlsx',
      [/Boat trip \| Saturday \| 45 \| yes/, /Kayak \| Monday/],
      [],
    ),
  },
  {
    id: 'v-hike',
    kind: 'edit',
    files: ['trip13.xlsx'],
    say: ['thursday we go hiking, its free, nothing to book'],
    judge: now(
      'trip13.xlsx',
      [/\| [^|]*[Hh]ik[^|]* \| Thursday \| (?:0|free)? ?\|/i, '| Boat trip |'],
      [],
    ),
  },
  {
    id: 'v-kayak',
    kind: 'edit',
    files: ['trip13.xlsx'],
    say: ['the kayak got cancelled'],
    judge: (made: Made) =>
      // Out of the list, or no longer booked.
      /Kayak \| Monday \| 35 \| (?:no|cancelled)/.test(
        made.text['trip13.xlsx'] ?? '',
      )
        ? null
        : now('trip13.xlsx', ['| Museum |', '| Boat trip |'], ['Kayak'])(made),
  },
  {
    id: 'v-cost',
    kind: 'ask',
    files: ['trip13.xlsx'],
    say: ['what does everything cost together'],
    judge: says(/158/),
  },
  {
    id: 'v-tot',
    kind: 'edit',
    files: ['trip13.xlsx'],
    say: ['put a total at the bottom'],
    judge: now('trip13.xlsx', [/[Tt]otal[^\n]*158/, '| Kayak |'], []),
  },
  {
    id: 'v-fleur',
    kind: 'edit',
    files: ['grades13.xlsx'],
    say: ['Fleur got 11 for maths after the retake'],
    judge: now('grades13.xlsx', [/Fleur \| 11 \| 16 \| 0/, /Kenji \| 17/], []),
  },
  {
    id: 'v-marta',
    kind: 'edit',
    files: ['grades13.xlsx'],
    say: ['Marta was absent one more time'],
    judge: now(
      'grades13.xlsx',
      [/Marta \| 12 \| 12 \| 6/, /Ilyas \| 14 \| 11 \| 2/],
      [],
    ),
  },
  {
    id: 'v-avg',
    kind: 'edit',
    files: ['grades13.xlsx'],
    say: ['add a column with the average of both'],
    judge: now(
      'grades13.xlsx',
      [/Ilyas \| 14 \| 11 \| 2 \| 12[.,]5/, /Marta \| 12 \| 12 \| 5 \| 12/],
      [],
    ),
  },
  {
    id: 'v-best',
    kind: 'ask',
    files: ['grades13.xlsx'],
    say: ['who is best in french'],
    judge: says(/Fleur/),
  },
  {
    id: 'v-goran',
    kind: 'edit',
    files: ['safety13.pptx'],
    say: ['Goran moved to room 8'],
    judge: now(
      'safety13.pptx',
      [/Goran Vidal, room 8/, 'Tell Goran right away'],
      ['room 3'],
    ),
  },
  {
    id: 'v-gloves',
    kind: 'edit',
    files: ['safety13.pptx'],
    say: ['gloves too'],
    judge: now(
      'safety13.pptx',
      [
        /## At the start[\s\S]*gloves[\s\S]*## Accidents/i,
        'Wear a helmet',
        'Check the ladder',
      ],
      [],
    ),
  },
  {
    id: 'v-fire',
    kind: 'edit',
    files: ['safety13.pptx'],
    say: ['make a slide about fire, with use the stairs and meet at the gate'],
    judge: now(
      'safety13.pptx',
      [/## [^\n]*fire[\s\S]*stairs[\s\S]*gate/i, 'Call 112'],
      [],
    ),
  },
  {
    id: 'v-word',
    kind: 'convert',
    files: ['safety13.pptx'],
    say: ['can you put this in word'],
    judge: made =>
      made.touched.length === 1 &&
      /\.docx$/.test(made.touched[0]) &&
      /Goran/.test(made.text[made.touched[0]])
        ? null
        : `touched ${made.touched}`,
  },
];

/** Clear and casual messages, as people mix them. */
export const FRESH14: Request[] = [
  {
    id: 'w-start',
    kind: 'edit',
    files: ['letter14.docx'],
    say: ['Change the start date to 15 April.'],
    judge: now('letter14.docx', ['15 April', '0473 55 66 77'], ['1 March']),
  },
  {
    id: 'w-name',
    kind: 'edit',
    files: ['letter14.docx'],
    say: ["It's Mr Verbeke, not Ms."],
    judge: now(
      'letter14.docx',
      ['Dear Mr Verbeke', 'Agata Nowak'],
      ['Ms Verbeke'],
    ),
  },
  {
    id: 'w-french',
    kind: 'edit',
    files: ['letter14.docx'],
    say: ['Add that I also speak French.'],
    judge: now('letter14.docx', [/French/, 'Dutch', 'Polish'], []),
  },
  {
    id: 'w-cafe',
    kind: 'edit',
    files: ['letter14.docx'],
    say: ['Please add to my experience: waitress at Café Luna, 2016 to 2017'],
    judge: now(
      'letter14.docx',
      [
        /## Experience[\s\S]*Luna, 2016 to 2017[\s\S]*## Languages/,
        'Bookshop De Vos',
      ],
      [],
    ),
  },
  {
    id: 'w-formal',
    kind: 'edit',
    files: ['letter14.docx'],
    say: ['Make the letter more formal'],
    judge: made => {
      const t = made.text[made.touched[0]] ?? '';
      return made.touched.length === 1 &&
        /Verbeke/.test(t) &&
        /Agata Nowak/.test(t) &&
        /0473 55 66 77/.test(t) &&
        /1 March/.test(t) &&
        !/I know a lot about/.test(t)
        ? null
        : `touched ${made.touched}: ${t.slice(0, 500)}`;
    },
  },
  {
    id: 'w-de',
    kind: 'edit',
    files: ['letter14.docx'],
    say: ['Translate this letter into German'],
    judge: made => {
      const t = made.text[made.touched[0]] ?? '';
      return made.touched.length === 1 &&
        /Bibliothek/i.test(t) &&
        /Agata Nowak/.test(t) &&
        /0473 55 66 77/.test(t) &&
        !/I have worked/.test(t)
        ? null
        : `touched ${made.touched}: ${t.slice(0, 500)}`;
    },
  },
  {
    id: 'w-check',
    kind: 'edit',
    files: ['letter14.docx'],
    say: ['Remove the line about being a reading volunteer.'],
    judge: now(
      'letter14.docx',
      ['Bookshop De Vos', '## Languages'],
      ['volunteer'],
    ),
  },
  {
    id: 'w-good',
    kind: 'none',
    files: ['letter14.docx'],
    say: ['Thanks, I hope they invite me!'],
    judge: untouched,
  },
  {
    id: 'w-years',
    kind: 'ask',
    files: ['letter14.docx'],
    say: ['How long did I work in the bookshop?'],
    judge: says(/six|6/i),
  },
  {
    id: 'w-lpdf',
    kind: 'convert',
    files: ['letter14.docx'],
    say: ['Can I have this as a PDF?'],
    judge: made =>
      made.touched.length === 1 &&
      /\.pdf$/.test(made.touched[0]) &&
      /Agata Nowak/.test(made.text[made.touched[0]])
        ? null
        : `touched ${made.touched}`,
  },
  {
    id: 'w-three',
    kind: 'edit',
    files: ['policy14.docx'],
    say: ['We now allow three days a week from home. Can you update that?'],
    judge: now(
      'policy14.docx',
      [/three days a week/, 'after three months'],
      ['two days'],
    ),
  },
  {
    id: 'w-meet',
    kind: 'edit',
    files: ['policy14.docx'],
    say: ['Meetings moved to Wednesday'],
    judge: now(
      'policy14.docx',
      [/Meetings are on Wednesday|on Wednesday/, '9:30 and 16:00'],
      ['Tuesday'],
    ),
  },
  {
    id: 'w-chair',
    kind: 'edit',
    files: ['policy14.docx'],
    say: ['Delete the sentence about the chair.'],
    judge: now('policy14.docx', ['25 euros a month'], ['chair']),
  },
  {
    id: 'w-laptop',
    kind: 'edit',
    files: ['policy14.docx'],
    say: ['Add a section called Laptop that says the company lends you one.'],
    judge: now(
      'policy14.docx',
      [/## Laptop[\s\S]*(?:lend|loan)/i, '## Questions'],
      [],
    ),
  },
  {
    id: 'w-hours',
    kind: 'edit',
    files: ['policy14.docx'],
    say: ['Change 16:00 to 17:00'],
    judge: now('policy14.docx', ['9:30 and 17:00'], ['16:00']),
  },
  {
    id: 'w-pilar',
    kind: 'edit',
    files: ['policy14.docx'],
    say: ['Pilar is on leave, so questions go to Thomas'],
    judge: now('policy14.docx', [/Thomas/, '## Questions'], ['Ask Pilar']),
  },
  {
    id: 'w-hshort',
    kind: 'edit',
    files: ['policy14.docx'],
    say: ['Make the whole document shorter'],
    judge: made => {
      const t = made.text[made.touched[0]] ?? '';
      return made.touched.length === 1 &&
        /25 ?(?:euros|€)|€ ?25/.test(t) &&
        /Pilar/.test(t) &&
        /9:30/.test(t) &&
        !/You can be reached between 9:30 and 16:00. Meetings are on Tuesday in the office./.test(
          t,
        )
        ? null
        : `touched ${made.touched}: ${t.slice(0, 500)}`;
    },
  },
  {
    id: 'w-new',
    kind: 'ask',
    files: ['policy14.docx'],
    say: ['When can a new colleague work from home?'],
    judge: says(/three months|3 months/i),
  },
  {
    id: 'w-net',
    kind: 'edit',
    files: ['bills14.xlsx'],
    say: ['The internet bill is paid.'],
    judge: now(
      'bills14.xlsx',
      [/Internet \| January \| 39 \| yes/, /Water \| February \| 45 \| no/],
      [],
    ),
  },
  {
    id: 'w-march',
    kind: 'edit',
    files: ['bills14.xlsx'],
    say: ['Add the water bill for March: 44, not paid yet'],
    judge: now(
      'bills14.xlsx',
      [/Water \| March \| 44 \| no/, /Power \| February/],
      [],
    ),
  },
  {
    id: 'w-febp',
    kind: 'edit',
    files: ['bills14.xlsx'],
    say: ['Change the power bill of February to 128'],
    judge: now(
      'bills14.xlsx',
      [/Power \| February \| 128 \| no/, /Power \| January \| 118/],
      [],
    ),
  },
  {
    id: 'w-btotal',
    kind: 'edit',
    files: ['bills14.xlsx'],
    say: ['Add a row with the total'],
    judge: now(
      'bills14.xlsx',
      [/[Tt]otal[^\n]*375/, /Power \| February \| 131/],
      [],
    ),
  },
  {
    id: 'w-open',
    kind: 'ask',
    files: ['bills14.xlsx'],
    say: ['How much do I still have to pay?'],
    judge: says(/215/),
  },
  {
    id: 'w-jan',
    kind: 'ask',
    files: ['bills14.xlsx'],
    say: ['What did January cost in total?'],
    judge: says(/199/),
  },
  {
    id: 'w-salmon',
    kind: 'edit',
    files: ['menu14.xlsx'],
    say: ['Raise the price of the salmon to 23'],
    judge: now(
      'menu14.xlsx',
      [/Salmon \| main \| 23 \| 18/, /Risotto \| main \| 17/],
      [],
    ),
  },
  {
    id: 'w-soup',
    kind: 'edit',
    files: ['menu14.xlsx'],
    say: ['Rename onion soup to tomato soup'],
    judge: now(
      'menu14.xlsx',
      [/[Tt]omato soup \| starter \| 7 \| 24/],
      ['Onion soup'],
    ),
  },
  {
    id: 'w-income',
    kind: 'edit',
    files: ['menu14.xlsx'],
    say: ['Add a column Income: price times sold'],
    judge: now(
      'menu14.xlsx',
      [
        /Salmon \| main \| 21 \| 18 \| 378/,
        /Cheesecake \| dessert \| 8 \| 27 \| 216/,
      ],
      [],
    ),
  },
  {
    id: 'w-ice',
    kind: 'edit',
    files: ['menu14.xlsx'],
    say: ['Add ice cream, a dessert for 6 euros, none sold yet'],
    judge: now(
      'menu14.xlsx',
      [/\| [Ii]ce cream \| dessert \| 6 \| 0 \|/, '| Cheesecake |'],
      [],
    ),
  },
  {
    id: 'w-ris',
    kind: 'edit',
    files: ['menu14.xlsx'],
    say: ['We stopped serving risotto, remove it.'],
    judge: now('menu14.xlsx', ['| Salmon |', '| Cheesecake |'], ['Risotto']),
  },
  {
    id: 'w-pop',
    kind: 'ask',
    files: ['menu14.xlsx'],
    say: ['Which dish sells best?'],
    judge: says(/risotto/i),
  },
  {
    id: 'w-pages',
    kind: 'edit',
    files: ['lesson14.pptx'],
    say: ['The homework is pages 12 to 18.'],
    judge: now('lesson14.pptx', [/12 to 18/, 'Draw the cycle'], ['12 to 15']),
  },
  {
    id: 'w-snow',
    kind: 'edit',
    files: ['lesson14.pptx'],
    say: ['Add a bullet about snow on slide 2'],
    judge: now(
      'lesson14.pptx',
      [/## What happens[\s\S]*snow[\s\S]*## Homework/i, 'It rains'],
      [],
    ),
  },
  {
    id: 'w-test',
    kind: 'edit',
    files: ['lesson14.pptx'],
    say: ['The test is on Friday 13 June instead'],
    judge: now('lesson14.pptx', [/13 June/, 'Ten questions'], ['6 June']),
  },
  {
    id: 'w-end',
    kind: 'edit',
    files: ['lesson14.pptx'],
    say: ['Add a last slide with the title Any questions?'],
    judge: now('lesson14.pptx', [/## Any questions\?/, 'Ten questions'], []),
  },
  {
    id: 'w-title',
    kind: 'edit',
    files: ['lesson14.pptx'],
    say: ['Change the title of the presentation to How rain is made'],
    judge: now(
      'lesson14.pptx',
      [/# How rain is made/, '## What happens'],
      ['The water cycle'],
    ),
  },
  {
    id: 'w-draw',
    kind: 'edit',
    files: ['lesson14.pptx'],
    say: ['They do not have to draw the cycle any more.'],
    judge: now('lesson14.pptx', [/pages 12 to 15/], ['Draw the cycle']),
  },
  {
    id: 'w-nlp',
    kind: 'edit',
    files: ['lesson14.pptx'],
    say: ['Translate the slides into Dutch'],
    judge: made => {
      const t = made.text[made.touched[0]] ?? '';
      return made.touched.length === 1 &&
        /zon/i.test(t) &&
        /huiswerk/i.test(t) &&
        /juni/i.test(t) &&
        !/The sun warms/.test(t)
        ? null
        : `touched ${made.touched}: ${t.slice(0, 500)}`;
    },
  },
  {
    id: 'w-when',
    kind: 'ask',
    files: ['lesson14.pptx'],
    say: ['When is the test?'],
    judge: says(/6 June|June 6/),
  },
  {
    id: 'w-two',
    kind: 'edit',
    files: ['lesson14.pptx'],
    say: [
      'Change ten questions to eight questions.',
      'And call that slide Exam.',
    ],
    judge: now(
      'lesson14.pptx',
      [/## Exam/, /eight questions/i, '6 June'],
      ['Ten questions', '## Test'],
    ),
  },
  {
    id: 'w-handout',
    kind: 'convert',
    files: ['lesson14.pptx'],
    say: ['Turn this into a Word handout'],
    judge: made =>
      made.touched.length === 1 &&
      /\.docx$/.test(made.touched[0]) &&
      /sun/i.test(made.text[made.touched[0]])
        ? null
        : `touched ${made.touched}`,
  },
];

export const FRESH15: Request[] = [
  {
    id: 'x-rent',
    kind: 'edit',
    files: ['lease15.docx'],
    say: ['The rent goes up to 810 euros.'],
    judge: now('lease15.docx', ['810 euros a month', '1560 euros'], ['780']),
  },
  {
    id: 'x-pets',
    kind: 'edit',
    files: ['lease15.docx'],
    say: ['Add a rule: no pets'],
    judge: now(
      'lease15.docx',
      [/## Rules[\s\S]*no pets[\s\S]*## End/i, 'Quiet after 22:00'],
      [],
    ),
  },
  {
    id: 'x-bins',
    kind: 'edit',
    files: ['lease15.docx'],
    say: ['Bins go out on Thursday'],
    judge: now(
      'lease15.docx',
      [
        /Bins out on Thursday|Bins (?:go )?out on Thursday/,
        'No smoking inside',
      ],
      ['Monday'],
    ),
  },
  {
    id: 'x-notice',
    kind: 'edit',
    files: ['lease15.docx'],
    say: ['Make it three months notice'],
    judge: now('lease15.docx', [/three months/, '30 days'], ['two months']),
  },
  {
    id: 'x-tenant',
    kind: 'edit',
    files: ['lease15.docx'],
    say: ['The tenant is Ella Maes, not Jonas'],
    judge: now('lease15.docx', ['Ella Maes', 'Mrs Aydin'], ['Jonas']),
  },
  {
    id: 'x-smoke',
    kind: 'edit',
    files: ['lease15.docx'],
    say: ['Take out the smoking rule'],
    judge: now('lease15.docx', ['Quiet after 22:00', '## Rules'], ['smoking']),
  },
  {
    id: 'x-lde',
    kind: 'edit',
    files: ['lease15.docx'],
    say: ['Translate the contract into German'],
    judge: made => {
      const t = made.text[made.touched[0]] ?? '';
      return made.touched.length === 1 &&
        /Miete/i.test(t) &&
        /Aydin/.test(t) &&
        /780/.test(t) &&
        /1560/.test(t) &&
        /## /.test(t) &&
        !/No smoking/.test(t)
        ? null
        : `touched ${made.touched}: ${t.slice(0, 900)}`;
    },
  },
  {
    id: 'x-dep',
    kind: 'ask',
    files: ['lease15.docx'],
    say: ['When do I get my deposit back?'],
    judge: says(/30/),
  },
  {
    id: 'x-lpdf',
    kind: 'convert',
    files: ['lease15.docx'],
    say: ['Could I get a PDF version?'],
    judge: made =>
      made.touched.length === 1 &&
      /\.pdf$/.test(made.touched[0]) &&
      /Aydin/i.test(made.text[made.touched[0]])
        ? null
        : `touched ${made.touched}`,
  },
  {
    id: 'x-eight',
    kind: 'edit',
    files: ['recipe15.docx'],
    say: ['I only have 250 g of lentils, change that'],
    judge: now('recipe15.docx', ['250 g red lentils', '2 carrots'], ['300 g']),
  },
  {
    id: 'x-cumin',
    kind: 'edit',
    files: ['recipe15.docx'],
    say: ['Add a teaspoon of cumin to the ingredients'],
    judge: now(
      'recipe15.docx',
      [/## You need[\s\S]*cumin[\s\S]*## How/i, '1 onion'],
      [],
    ),
  },
  {
    id: 'x-bread',
    kind: 'edit',
    files: ['recipe15.docx'],
    say: ['Delete the last line'],
    judge: now('recipe15.docx', ['Cook for 25 minutes'], ['Serve with bread']),
  },
  {
    id: 'x-steps',
    kind: 'edit',
    files: ['recipe15.docx'],
    say: ['Make the how to make it part shorter'],
    judge: now(
      'recipe15.docx',
      [/## How to make it/, '300 g red lentils', /25/],
      [
        'Cut the carrots and the onion. Fry them for 5 minutes. Add the lentils and the stock. Cook for 25 minutes.',
      ],
    ),
  },
  {
    id: 'x-tips',
    kind: 'edit',
    files: ['recipe15.docx'],
    say: ['Add a section Tips that says it keeps for 3 days in the fridge'],
    judge: now(
      'recipe15.docx',
      [/## Tips[\s\S]*(?:3|three) days/i, 'Serve with bread'],
      [],
    ),
  },
  {
    id: 'x-yum',
    kind: 'none',
    files: ['recipe15.docx'],
    say: ['That sounds delicious!'],
    judge: untouched,
  },
  {
    id: 'x-time',
    kind: 'ask',
    files: ['recipe15.docx'],
    say: ['How long does it take?'],
    judge: says(/40/),
  },
  {
    id: 'x-sof11',
    kind: 'edit',
    files: ['hours15.xlsx'],
    say: ['Sofie worked 35 hours in week 11'],
    judge: now(
      'hours15.xlsx',
      [/Sofie \| 11 \| 35 \| 20/, /Sofie \| 10 \| 38/],
      [],
    ),
  },
  {
    id: 'x-pay',
    kind: 'edit',
    files: ['hours15.xlsx'],
    say: ['Add a column Pay with hours times rate'],
    judge: now(
      'hours15.xlsx',
      [/Sofie \| 10 \| 38 \| 20 \| 760/, /Amir \| 11 \| 30 \| 22 \| 660/],
      [],
    ),
  },
  {
    id: 'x-amir12',
    kind: 'edit',
    files: ['hours15.xlsx'],
    say: ['Add Amir for week 12 with 28 hours, same rate'],
    judge: now(
      'hours15.xlsx',
      [/Amir \| 12 \| 28 \| 22/, /Amir \| 11 \| 30/],
      [],
    ),
  },
  {
    id: 'x-sofh',
    kind: 'ask',
    files: ['hours15.xlsx'],
    say: ['How many hours did Sofie work in total?'],
    judge: says(/70/),
  },
  {
    id: 'x-htot',
    kind: 'edit',
    files: ['hours15.xlsx'],
    say: ['Add a total of the hours at the bottom'],
    judge: now('hours15.xlsx', [/[Tt]otal[^\n]*124/], []),
  },
  {
    id: 'x-oskar',
    kind: 'edit',
    files: ['guests15.xlsx'],
    say: ['Oskar can come after all'],
    judge: now(
      'guests15.xlsx',
      [/Oskar \| yes \| vegan \| 2/, /Lena \| yes/],
      [],
    ),
  },
  {
    id: 'x-tom',
    kind: 'edit',
    files: ['guests15.xlsx'],
    say: ['Move Tom to table 1'],
    judge: now('guests15.xlsx', [/Tom \| yes \| none \| 1/, /Oskar \| no/], []),
  },
  {
    id: 'x-gwen',
    kind: 'edit',
    files: ['guests15.xlsx'],
    say: ['Gwen is coming too, she is vegan, table 3'],
    judge: now('guests15.xlsx', [/Gwen \| yes \| vegan \| 3/, '| Tom |'], []),
  },
  {
    id: 'x-count',
    kind: 'ask',
    files: ['guests15.xlsx'],
    say: ['How many people are coming?'],
    judge: says(/3|three/i),
  },
  {
    id: 'x-launch',
    kind: 'edit',
    files: ['plan15.pptx'],
    say: ['Launch is now 26 May'],
    judge: now('plan15.pptx', [/26 May/, 'Build in April'], ['12 May']),
  },
  {
    id: 'x-test',
    kind: 'edit',
    files: ['plan15.pptx'],
    say: ['Add testing in May to the steps'],
    judge: now(
      'plan15.pptx',
      [/## Steps[\s\S]*test[\s\S]*## Budget/i, 'Launch on 12 May'],
      [],
    ),
  },
  {
    id: 'x-who',
    kind: 'edit',
    files: ['plan15.pptx'],
    say: ['Add a slide called Team with Nora and Felix'],
    judge: now(
      'plan15.pptx',
      [/## Team[\s\S]*Nora[\s\S]*Felix/, 'Build 9000 euros'],
      [],
    ),
  },
  {
    id: 'x-pes',
    kind: 'edit',
    files: ['plan15.pptx'],
    say: ['Translate the presentation into Spanish'],
    judge: made => {
      const t = made.text[made.touched[0]] ?? '';
      return made.touched.length === 1 &&
        /dise/i.test(t) &&
        /4000/.test(t) &&
        /9000/.test(t) &&
        /12/.test(t) &&
        !/Customers ask|The old site/.test(t)
        ? null
        : `touched ${made.touched}: ${t.slice(0, 900)}`;
    },
  },
  {
    id: 'x-pword',
    kind: 'convert',
    files: ['plan15.pptx'],
    say: ['Can you give me this as a Word document?'],
    judge: made =>
      made.touched.length === 1 &&
      /\.docx$/.test(made.touched[0]) &&
      /Design/i.test(made.text[made.touched[0]])
        ? null
        : `touched ${made.touched}`,
  },
];

/** Whole conversations, as they were had by hand on the phone. */
export const TALKS: Request[] = [
  {
    id: 't-letter-es',
    kind: 'edit',
    say: [
      'Make a Word document with a thank you letter to my landlord, Mr Peeters',
      'Translate it into Spanish',
    ],
    judge: made =>
      /gracias|agradec/i.test(Object.values(made.text).join(' '))
        ? null
        : `no Spanish: ${JSON.stringify(made.text).slice(0, 1200)}`,
  },
  {
    id: 't-cv-short',
    kind: 'edit',
    say: [
      'Write a short CV for Ana Lima, a junior accountant in Porto, as a Word document',
      'Make it shorter',
    ],
    judge: made =>
      Object.values(made.versions).some(version => version > 1)
        ? null
        : `not changed: ${made.answer.slice(0, 900)}`,
  },
  {
    id: 't-fruit-sum',
    kind: 'ask',
    say: [
      'Make an Excel list of 4 fruits with the price of each and a total row',
      'Rename the price column to Cost',
      'What do all the fruits cost together?',
    ],
    judge: made =>
      /\d/.test(made.answer) &&
      !/quer(?:y|ies)|column name|fail/i.test(made.answer)
        ? null
        : `no amount: ${made.answer.slice(0, 900)}`,
  },
  {
    id: 't-mild',
    kind: 'edit',
    files: ['landlord.docx'],
    say: ['Milder please, and sign it as Ana Lima'],
    judge: made => {
      const text = made.text[made.touched[0]] ?? '';
      return !made.touched.length
        ? 'not changed'
        : /Ana Lima\W*$/.test(text) &&
            /Costa/.test(text) &&
            /Dec/.test(text) &&
            !/I am writing to inform you[^]*I kindly request/.test(text)
          ? null
          : text;
    },
  },
  {
    id: 't-cv-template',
    kind: 'edit',
    files: ['resume.docx'],
    say: ['Make this shorter'],
    judge: made => {
      const text = made.text[made.touched[0]] ?? '';
      const left = [
        '[Address]',
        '[University Name]',
        'bank reconciliations',
        'Skills',
        'mock budget',
      ].filter(part => !text.toLowerCase().includes(part.toLowerCase()));
      return made.touched.length === 1 &&
        !left.length &&
        // More than the summary: these lines were long too.
        !/ensuring compliance with company standards[^]*identifying and resolving discrepancies promptly/i.test(
          text,
        )
        ? null
        : `touched ${made.touched}, lost ${left}: ${text.slice(0, 1500)}`;
    },
  },
  {
    id: 't-csv-total',
    kind: 'edit',
    files: ['expenses.csv'],
    say: ['What did I spend in total?', 'Add a total row'],
    judge: made => {
      const t = made.text[made.touched[0]] ?? '';
      return made.touched.length === 1 && /71[.,]44/.test(t)
        ? null
        : `touched ${made.touched}: ${t} ${made.answer.slice(0, 300)}`;
    },
  },
  {
    id: 't-csv-row',
    kind: 'edit',
    files: ['expenses.csv'],
    say: ['Add 4.50 for coffee on 14 November, it is food'],
    judge: made => {
      const t = made.text[made.touched[0]] ?? '';
      return made.touched.length === 1 &&
        /coffee/i.test(t) &&
        /4[.,]50?/.test(t) &&
        /Pizza/.test(t)
        ? null
        : `touched ${made.touched}: ${t} ${made.answer.slice(0, 300)}`;
    },
  },
  {
    id: 't-csv-cell',
    kind: 'edit',
    files: ['expenses.csv'],
    say: ['The pizza was 19 not 18'],
    judge: made => {
      const t = made.text[made.touched[0]] ?? '';
      return made.touched.length === 1 &&
        /Pizza[^\n]*19/.test(t) &&
        !/Pizza[^\n]*18/.test(t)
        ? null
        : `touched ${made.touched}: ${t} ${made.answer.slice(0, 300)}`;
    },
  },
  {
    id: 't-csv-drop',
    kind: 'edit',
    files: ['expenses.csv'],
    say: ['Remove the bus ticket'],
    judge: made => {
      const t = made.text[made.touched[0]] ?? '';
      return made.touched.length === 1 && !/Bus/.test(t) && /Pizza/.test(t)
        ? null
        : `touched ${made.touched}: ${t} ${made.answer.slice(0, 300)}`;
    },
  },
  // Real phones, 2026-12-22 (Galaxy S24, Gemma E2B).
  {
    id: 't-form-after-slides',
    kind: 'pdf',
    files: ['form.pdf'],
    say: [
      'Make a PowerPoint from these notes: launch is 4 March, budget 20k, Ana does the website',
      '+form.pdf',
      'Fill this in: Ana Lima, born 3 May 1998, Porto',
    ],
    judge: made =>
      /Ana Lima/.test(JSON.stringify(made.fields['form.pdf'] ?? {}))
        ? null
        : `form not filled; touched ${made.touched}: ${made.answer.slice(0, 300)}`,
  },
  {
    id: 't-pdf-of-nothing',
    kind: 'none',
    say: ['Make this shorter', 'Can I have this as a PDF?'],
    judge: made =>
      made.touched.length === 0
        ? null
        : `made ${made.touched}: ${JSON.stringify(made.text).slice(0, 300)}`,
  },
];
