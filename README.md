# SF2e Character Builder

SF2e Character Builder makes a Starfinder 2e character in one window of Foundry VTT, from ancestry to equipment. You choose one thing at a time and the character sheet fills in beside you, with a list of what is still missing. When the list is empty, one click creates the character.

The same window plans levels 2 to 20. If the feat you want at level 8 needs a skill you have not raised, you find out while you are still planning level 3.

![The builder on the class step: the steps on the left, the classes in the middle with Operative selected, and the character's Hit Points, AC, attributes and to-do list on the right](docs/images/class-step.webp)

[![Buy Me a Coffee](https://img.shields.io/badge/Buy_Me_a_Coffee-Donate-FFDD00?style=for-the-badge&logo=buy-me-a-coffee&logoColor=black)](https://buymeacoffee.com/mestredigital) [![More Modules](https://img.shields.io/badge/Foundry%20VTT-More%20Modules-red?style=for-the-badge&logo=gamepad)](https://mestredigital.online/pages/projetos-en)

**[Read the user guide](docs/WIKI.md)**

## What it does

### Building a character

The builder goes through ancestry, background, class, attributes, skills and languages, feats, spells and equipment. A step your character does not need, such as spells for a Soldier, does not appear.

- Every choice is saved as you make it. Close the window and continue another day.
- The sheet on the right shows Hit Points, AC, saves and the rest with the choices made so far.
- The options of a class can be compared side by side.
- A coach explains the rules behind each page and warns you when your background and your class train the same skill.
- Feat prerequisites are marked as met, not met or unknown. The marks do not block you.
- The equipment step has a cart, item grades and your starting credits, and suggests an armor and a weapon your class is trained in.

### Planning and levelling up

You can plan as many levels as you want, before or after creating the character. When it is time to level up, open **Builder** on the character sheet and click the **Level up to** button. The builder applies what you planned for that level.

![Choosing a level 2 class feat, with each prerequisite marked as met, not met or unknown](docs/images/level-feat.webp)

It also works on characters made without it. The builder reads the sheet and you continue from the level the character is at.

A game that starts above level 1 is covered too. Plan the levels, choose where to start, and the character is created at that level with its starting wealth.

A Mechanic's drone, a Technomancer's familiar and a pet are built in the same window and level up with the character.

## Quick start

1. Open the **Actors** tab in the sidebar and click **Create character**.
2. Make the choices of each step.
3. Buy your equipment, or skip it and keep the credits.
4. Type a name in **Review and create** and click **Create character**.

Players can do this without permission to create actors, as long as a GM is connected and their role has the **Query Users** permission.

The [user guide](docs/WIKI.md) explains each step, the settings for the GM and what is left to the character sheet.

## Installation

Install it with this manifest link:

```
https://github.com/brunocalado/sf2e-builder/releases/latest/download/module.json
```

It needs Foundry VTT v14 and the Starfinder 2e system 1.7.2 or later. It also requires the [SF2e Toolkit](https://github.com/brunocalado/sf2e-toolkit) module, which holds the look shared by the SF2e modules.

## Feedback

If you find a bug or have an idea, [open an issue](https://github.com/brunocalado/sf2e-builder/issues). The [changelog](CHANGELOG.md) lists what changed in each version.

## License

The module's code is licensed under the GNU General Public License version 3. The ORC License and Paizo's Community Use Policy below cover only the Paizo material the module uses: the rules text in its Drones compendium, the rules and tables it applies, and the Paizo names and terms it mentions. They do not apply to the code.

[docs/ASSETS.md](docs/ASSETS.md) lists every asset.

The Drones compendium holds rules text from Starfinder Tech Core, and the builder applies rules and tables from Starfinder Player Core and Starfinder GM Core. All of it is used under the ORC License. The module contains no Reserved Material.

ORC Notice: This product is licensed under the ORC License located at the Library of Congress at TX 9-307-067 and available online at various locations including [paizo.com/orclicense](https://paizo.com/orclicense), [azoralaw.com/orclicense](https://azoralaw.com/orclicense), and others. All warranties are disclaimed as set forth therein.

*Starfinder Player Core* © 2025 Paizo Inc. Authors: Jessica Catalan, Thurston Hillman, Jenny Jarzabski, Mike Kimmel, and Dustin Knight.

*Starfinder GM Core* © 2025 Paizo Inc. Authors: Jessica Catalan, Thurston Hillman, Jenny Jarzabski, Mike Kimmel, and Dustin Knight.

*Starfinder Tech Core* © 2026 Paizo Inc. Authors: James Abendroth, Alexander Augunas, Kate Baker, James Beck, Vishesh Bhartiya, Harry Bigle, Joseph Blomquist, Tineke Bolleman, Jessica Catalan, Brite Cheney, John Curtin, Alison Cybe, Kim Frandsen, Sasha Laranoa Harving, Dustin Knight, Derry Luttrell, Mahpiya, Randal Meyer, Solomon St. John, Tony Saunders, Abbey Schnell, Sam W Tennyson, Aras Yazgan.

SF2e Character Builder uses trademarks and/or copyrights owned by Paizo Inc., used under Paizo's Community Use Policy ([paizo.com/licenses/communityuse](https://paizo.com/licenses/communityuse)). We are expressly prohibited from charging you to use or access this content. SF2e Character Builder is not published, endorsed, or specifically approved by Paizo. For more information about Paizo Inc. and Paizo products, visit [paizo.com](https://paizo.com).

To contact the author, open an issue at [github.com/brunocalado/sf2e-builder](https://github.com/brunocalado/sf2e-builder/issues).

## 🧰 My Starfinder 2e Modules

| Module | Description |
| :--- | :--- |
| 🧑‍🚀 [**Character Builder**](https://github.com/brunocalado/sf2e-builder) | Creates a character in one window, from ancestry to equipment, and plans levels 2 to 20. |
| ⚔️ [**Combater**](https://github.com/brunocalado/sf2e-combater) | Counts actions and reactions, suggests full turns, and records what the party knows about each enemy. |
| ☢️ [**Hazarder**](https://github.com/brunocalado/sf2e-hazarder) | Runs hazards: their turns, their actions, and the checks that disable them. |
| 📜 [**Quick Rules**](https://github.com/brunocalado/sf2e-quickrules) | One search for every rule, condition, action, trait, spell and item. |
| 🚀 [**Starship Battle**](https://github.com/brunocalado/sf2e-sbattle) | Tactical starship combat, with the crew at their stations and a sensor map. |
| 🎲 [**Stellar Rolls**](https://github.com/brunocalado/sf2e-stellar-rolls) | The GM asks for a check, and everyone watches the dice land on a 3D table made from the map. |
| 🛒 [**Store**](https://github.com/brunocalado/sf2e-store) | A shop window where players search, buy and sell the official equipment. |
| 🐾 [**Summons**](https://github.com/brunocalado/sf2e-summons) | Puts summoned creatures on the map and removes them when the spell ends. |
| 🎨 [**Toolkit**](https://github.com/brunocalado/sf2e-toolkit) | The look shared by these modules. It does nothing alone; the others require it. |
| 👁️ [**Visioner**](https://github.com/brunocalado/sf2e-visioner) | Tracks who can see whom, and how much cover each target has. |
