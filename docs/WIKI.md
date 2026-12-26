# SF2e Character Builder wiki

How to build a Starfinder 2e character, plan its levels and level it up, for players and for the GM. For a short description of the module, see the [README](../README.md).

## Contents

- [Install](#install)
- [Before you start](#before-you-start)
- [Your first character](#your-first-character)
- [The builder window](#the-builder-window)
- [The steps](#the-steps)
- [Buying equipment](#buying-equipment)
- [Creating the character](#creating-the-character)
- [Planning levels 2 to 20](#planning-levels-2-to-20)
- [Levelling up](#levelling-up)
- [Starting above level 1](#starting-above-level-1)
- [Characters made on the sheet](#characters-made-on-the-sheet)
- [Drones, familiars and pets](#drones-familiars-and-pets)
- [For the GM](#for-the-gm)
- [What is left to the character sheet](#what-is-left-to-the-character-sheet)
- [Common questions](#common-questions)

## Install

You need Foundry VTT v14 and the Starfinder 2e system (`sf2e`) 1.7.2 or later. The [SF2e Toolkit](https://github.com/brunocalado/sf2e-toolkit) module (`sf2e-toolkit`) is required as well: it holds the look shared by the SF2e modules.

1. In Foundry's setup screen, open **Add-on Modules** and click **Install Module**.
2. Paste this manifest link:

   ```
   https://github.com/brunocalado/sf2e-builder/releases/latest/download/module.json
   ```

3. Launch your world, open **Manage Modules** and enable **SF2e Character Builder**.

## Before you start

The options come from the compendiums of your world, so there is nothing to import.

Three words come up through this page:

- A draft is a character you have started and not finished. It is a real actor of level 0, and only you and the GM see it.
- The plan is every choice you made in the builder, including those for levels you have not reached. It is saved on the character.
- Creating the character writes the plan's first level to the character sheet. Until then nothing is final.

## Your first character

1. Open the **Actors** tab in the sidebar and click **Create character** at the bottom.
2. Go through the steps in order. When a step has nothing left to choose, click **Continue to** at the bottom of the page.
3. Type a name, in the header or in the last step.
4. In **Review and create**, look at what is listed under **Still to finish**. Click an item to go to the page that resolves it.
5. Click **Create character**. The builder writes everything and opens the character sheet.

You can close the window at any point. Every choice is saved to the draft as you make it, and the header says **Draft saved**. Next time, **Create character** lists your unfinished characters so you can continue one or choose **Start a new character**. The builder opens at the first page that still needs something.

Changing your ancestry, heritage, background or class can clear picks that no longer fit. The right side then says what was cleared, and **Undo** puts the plan back as it was. The button stays until your next choice.

To delete a draft, open it and click **Discard draft**. The builder asks you to confirm, because this cannot be undone.

## The builder window

![The builder on the class step: the steps on the left, the classes in the middle with Operative selected, and the character's Hit Points, AC, attributes and to-do list on the right](images/class-step.webp)

The window has one size. Drag its title bar to move it, and it opens in the same place next time. On a screen too small for it, the whole window is drawn smaller.

The left side lists the steps, each with what it holds or what it still needs, such as "2 boosts left". You can click any step, in any order.

The middle is the page you are on. The **i** button on it explains why the choice matters. Long lists have a filter field, which looks for every word you type. A background is also found by the skills, Lore and attributes it gives, a feat by its traits and prerequisites, a spell by its traits, and an item by its traits, damage type, group and category.

Click an option to read its full description before you decide. What you picked is highlighted, a lock marks what the character gets automatically, and a dashed outline marks what you cannot take now.

The right side is the character sheet as it would be with your choices so far. It shows Hit Points, AC, Perception, saves, class DC, the spell DC and spell attack of a class that casts spells, attributes, Bulk and the credits you have left. Under it are:

- **Coach**, with advice about the page you are on. It explains the rules behind a choice and points out overlaps, such as a skill that both your background and your class train.
- **To finish level 1**, the list of what is missing. Click an item to go to it.

## The steps

### Ancestry

Choose an ancestry, then a heritage. The heritage page lists the ancestry's own heritages and the versatile ones any ancestry can have. If either asks you for something else, a page for that choice follows.

### Background

A background trains a skill and a Lore, gives two attribute boosts and usually a skill feat.

### Class

Choose the class, then its key attribute if the class lets you, then its options, such as a Mystic's connection. **Open comparison** puts the options side by side in a table. Click **Choose** in a column to pick one, or **Back to the cards** to return.

### Drone

Only a Mechanic who picked the Drone exocortex sees this step. See [Drones, familiars and pets](#drones-familiars-and-pets).

### Attributes

Each row of the table is a source of boosts: ancestry, background, key attribute and the four boosts of level 1. Click a cell to put a boost there and click it again to take it back. The last column says how many boosts the row has left, and the last row shows the resulting modifiers.

![The attribute boosts table, with a row for each source of boosts and the resulting modifiers at the bottom](images/attributes-step.webp)

- Voluntary flaws are optional. You can leave that row empty.
- The option above the table swaps your ancestry's boosts and flaw for two free boosts.
- No attribute can go above +4 at level 1.

### Skills and languages

Pick the skills your class lets you choose. Skills you already have show where they came from. When two sources train the same skill, you get another pick instead.

A Lore counts as one pick. Type its subject, such as Law, and click **Add Lore**.

Languages have their own page. Ask your GM before picking an uncommon or a rare one.

### Feats

There is one page for each feat slot of level 1. Every prerequisite is marked with ✓ when your character meets it, ✗ when it does not, and ? when the builder cannot tell. The mark is information only. The builder does not stop you from taking the feat. A feat marked ✗ is listed under **Check with your GM**.

The last page is **Bonus feats**, for feats your GM grants outside the normal slots. Click **Add bonus feat**, pick it, and write down why you got it if you want. If you have none, continue.

### Spells

Mystics, Technomancers and Witchwarpers see this step. Choose your cantrips and your 1st-rank spells. A Technomancer also chooses the spells prepared for the first day, which can change every day after that. Spells your class or its options grant are already in the list. **Open item sheet**, beside a spell's description, shows its actions, range and defense.

If the page says your tradition is missing, go back to the Class step and choose the option it names.

From level 3 on, Mystics and Witchwarpers also choose signature spells, one for each spell rank. Those are in the **Levels 2–20** step.

## Buying equipment

A level 1 character has 150 credits, unless the GM changed it.

Items are split into Weapons, Armor, Shields, Gear, Augmentations, Consumables, Ammo and Containers. **Affordable only** hides what costs more than you have left. Click an item's name to read its description and **Add** to put it in the cart. **Open item sheet**, under the description, shows its numbers, such as a weapon's damage.

![The equipment step, with the list of weapons, the cart holding a travel suit and a pistol, and the credits left](images/equipment-step.webp)

**Suggested for** your class shows the lowest-priced armor and ranged weapon of the best category you are trained in. You can add one of them, or both with **Add both**.

In the cart you can:

- change the quantity;
- choose the grade of a weapon, armor or shield, which changes its price;
- choose which armor is **Worn** (the first one you add is worn already);
- take an item out.

The sheet on the right changes as you buy, so you can see what an armor does to your AC.

You cannot create the character while the cart costs more than you have. Credits you do not spend are kept on a credstick, and an empty cart is fine.

Some items ask for a choice, such as a Solarian's crystals. Pick it in the cart, on the item's own line. The same item bought twice can have a different choice each time.

## Creating the character

The **Review and create** step shows the whole character. Each card has an **Edit** button that goes back to its step. Here you also fill in the name, the portrait, and the optional details: pronouns, age, home world and port of call. The portrait button only appears if your role can browse files.

Players also see **Make this my character**, which sets the new character as the one assigned to their user. It is already on if they have none.

**Create character** is available once nothing is open. The system asks you nothing along the way, because the builder already has every answer. If the creation fails, it is undone and your draft stays as it was.

Equipment is written after the character. If only that part fails, the character is kept and the button changes to **Finish equipment**, so you can fix the cart and try again.

Some feats need something the builder does not do. When your character has one, **Still to do on the sheet** lists it:

- the formulas of Grenade Specialist, Serum Crafting, Tech Crafting, Magical Crafting and Hot Ride, which go in the Crafting tab;
- the second toolkit of Custom Rig;
- the cantrip of Ancestral Cantrip, the innate cantrips and spells other feats give, and the cantrips Cantrip Expansion or a spellcasting dedication adds;
- the Lore skill of Additional Lore, whatever gives you that feat, and its increase at levels 3, 7 and 15;
- the skill or Lore a few other feats let you choose, such as Historian and Cross Research;
- the second chassis of Convertible Chassis, which is set up on the drone's own sheet;
- the skill of a feat the system does not train by itself, such as Studious Engineer, Divine Bond or Xenodruid Bond;
- a medkit or a hacking toolkit, when a feat needs one and it is not in the cart.

## Planning levels 2 to 20

The **Levels 2–20** step has a timeline with every level. You can use it before or after creating the character, and you do not have to plan them all.

Each level is marked as **On the sheet**, **Planned**, **Needs a choice** or **Not started**. The letters under it say what the level asks for: A for an ancestry feat, C for a class feat, S for a skill feat, G for a general feat, T for a trained skill, L for a language, ↑ for a skill increase, B for boosts, Sp for spells and D for the drone. FA is the archetype feat, when your game uses Free Archetype, and M is the mythic feat, when it uses the Mythic variant.

![The Levels 2–20 step open on level 3, with the timeline on top and the feats and skill increase that level asks for](images/level-timeline.webp)

Click a level to see its choices and what the class gives at that level. Then click a choice to open its page.

Prerequisites are checked against your plan at that level. A feat that needs expert in Athletics at level 4 shows ✓ if you planned that increase at level 3. If you change an earlier level, the later ones are checked again.

A second dedication feat shows ✗ until you take two feats of the first archetype, and the dedication of your own class always does. With Free Archetype on, the first of these is a ?, because the GM may set that rule aside.

When a boost raises your Intelligence modifier, the level gives you one more trained skill (or Lore) and one more language. A feat that teaches languages, such as Multilingual, gives them at the level you take it. A feat that trains a skill you already have, such as Soldier Dedication, gives you another skill instead, unless the feat says otherwise. A pick you leave open does not stop the level: it is listed under **Optional, still open**.

A Mechanic gets one more skill increase and one more skill feat at levels 3, 7 and 15, from Mechanic's Ingenuity. Both must be for Computers or Crafting.

A Mystic or a Witchwarper chooses a signature spell of rank 1 and one of rank 2 at level 3, and one more at each level that opens a new rank. You pick them from the spells you know by then, and the sheet gets them marked. A level without one can still be taken. If you change a signature spell on the sheet later, the builder keeps your change.

If the GM turned on Free Archetype or Gradual Attribute Boosts in the system, the levels follow those rules.

## Levelling up

1. Open the character sheet and click **Builder** in its header.
2. In **Levels 2–20**, make every choice of the next level.
3. Click **Level up to 2** in the builder's header (the number is always your next level).

The button applies one level at a time, and stays disabled while that level has a choice open. If something fails, the level is undone. Levelling up never adds credits or items.

Once the character is created, the level 1 steps are shown but not edited. The same goes for each level you apply. To change something the character already has, change it on the character sheet. The builder reads the sheet again each time it opens.

## Starting above level 1

1. In **Levels 2–20**, plan every level up to the one you want to start at.
2. In **Equipment**, choose the level in **Start at level**. The list only offers levels whose choices are all made.
3. Buy equipment with the wealth of that level.
4. Create the character. The builder writes level 1, applies the planned levels one by one, and then adds the equipment.

By default the character gets some permanent items for free and a sum of credits, as in the Character Wealth table of the GM Core. Each free item is a slot with an item level. In the cart, a list on each item decides whether it uses a slot or your credits. A slot takes a permanent item of its level or lower, and an unused slot gives no credits.

Credits have a limit too:

| Starting wealth | Permanent items | Consumables, grenades and ammo |
| --- | --- | --- |
| Permanent items and currency | Up to one level below yours | Up to your level |
| Lump sum or custom amount | Up to one level below yours | Up to one level below yours |

At level 1 there is no limit other than the price.

If a level or the equipment fails, what was already written is kept, and the button in **Review and create** finishes the rest.

## Characters made on the sheet

The **Builder** button is on every character you own, including those made without the builder. It reads the character and shows its levels as already taken, and you can plan and apply the next ones from there.

What the plan cannot represent is listed under **Kept as is** on the right side. It stays on the character and the builder does not touch it.

## Drones, familiars and pets

### A Mechanic's drone

Pick the Drone exocortex and the **Drone** step appears. Choose a chassis, which you can compare like class options, then the drone's name, image and first customizations. The right side gets a **Drone** tab with its stats.

The drone is created together with the character, linked to it and owned by the same players. When a level gives the drone something to choose, that level has a drone page. **Level up** raises both.

If the Mechanic was levelled on the sheet, or has no drone yet, the builder's header shows a button to create the drone or bring it to the character's level. It is available once the drone's pages have nothing open.

Customizations that change every day are changed on the drone's own sheet.

### Familiars and pets

The Technomancer's Familiar feat and the Pet general feat add a page to the level where you take them. Choose the companion's name, image and abilities there. Enhanced Familiar and Incredible Familiar let you choose more abilities at their own levels.

The companion is created when you apply that level. From then on it follows the character's level. A character has only one companion of this kind, so taking both feats changes the one you have.

## For the GM

### What players need

By default, players in Foundry cannot create actors. The builder asks the GM's client to do it for them, with no click from you. For that:

- a GM must be connected when a player starts a new character, creates it, or creates a drone or a familiar;
- the player's role needs the **Query Users** permission.

A player can open and plan a draft they already have with no GM connected. Players with the **Create New Actors** permission do not depend on the GM.

Other players do not see a draft. When the character is created, they get Limited permission on it.

A player who goes through your client can have 5 unfinished drafts. Your client also stops after starting 20 characters and creating 20 companions for the same player. Reload your page to reset those two counts.

### Settings

They are in **Game Settings**, **Configure Settings**, **SF2e Character Builder**.

| Setting | Who changes it | What it does |
| --- | --- | --- |
| Starting wealth above level 1 | GM | **Permanent items and currency** (default) and **Lump sum** follow the GM Core's table. **Custom amount** gives the credits set below |
| Custom starting credits | GM | The credits of every new character, at any level, when **Custom amount** is chosen. The default is 150 |
| Interface effects | Each user | Light motion in the builder window. On by default. It is also off when your operating system asks for reduced motion |

### Homebrew and other compendiums

The builder uses the items in every Item compendium of the world, including those from other modules, and the ones in the world's **Items** tab that the player can see. Items from the tab are grouped under **World**.

Something you add shows up the next time a builder window opens. If you edit an entry inside a compendium, reload the page to see the change.

## What is left to the character sheet

The builder does not cover:

- innate spells and the spells of an archetype's spellcasting dedication;
- daily preparations after the first day;
- installing upgrades, buying kits and selling items;
- choosing a deity;
- retraining and going down a level;
- importing from Pathbuilder;
- typing attribute modifiers by hand;
- the biography: appearance, backstory, beliefs and the rest of that tab (the builder writes only pronouns, age, home world and port of call).

Do these on the character sheet.

## Common questions

### The Create character button inside the builder is disabled.

Something is still open. Look at **Still to finish** in **Review and create**, or at the list on the right side. The name is required, and the cart cannot be over budget.

### It says a GM must be connected.

Your role cannot create actors, so the GM's client has to. Wait for the GM to join, or ask for the **Create New Actors** permission.

### It says the GM's client did not answer in time.

Check that the GM's Foundry tab is open and try again. If the character was created after all, the builder picks up that one instead of making another.

### It says the GM's client refused the request.

The reason is in the console of your own browser. Press **F12** to see it.

### It says the GM's client has started too many characters or companions for me.

The GM reloads their Foundry page (F5), and then you can try again.

### It says the character was created but has not reached my client yet.

Wait a moment and try again. The builder picks up the one already made.

### I cannot start another character because I have too many unfinished ones.

Click **Create character**, open one from the list, and finish it or click **Discard draft**.

### I cannot change my ancestry, class or level 1 feats any more.

The character is already created. Change them on the character sheet.

### The Level up button is disabled.

The next level still has a choice open. Hover over the button to see how many, and make them in **Levels 2–20**.

### A feat has an ✗ and the builder let me take it.

The marks inform and do not block. Talk to your GM if you want to take a feat without meeting its prerequisites.

### A level I want is missing from Start at level.

Every level up to it needs all its choices made in **Levels 2–20**.
