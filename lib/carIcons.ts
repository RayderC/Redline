// The drawn cars: side views facing right, tinted in the car's own color. Plain SVG text, so the map's pins and the
// pages draw the same thing. No logos. Shared by the server and the browser.

interface Shape {
  id: string; label: string; group: "Muscle and sports" | "Everyday" | "Big and adventure";
  /** For places that can only show text, like notifications. */
  emoji: string;
  body: string; glass: string;
  /** Wheel centers, and their radius. */
  wheels: [number, number, number];
  /** Drawn over the body: trim, spoilers, racks, lights. @c is the paint. */
  extra?: string;
  /** Drawn behind the body. */
  back?: string;
}

const dark = "#11131c", line = 'fill="none" stroke="#000" stroke-opacity=".35" stroke-width="1"';
const head = (x: number, y: number, w = 6) => `<path d="M${x} ${y}h-${w}l-2 -2.6h${w - 1}z" fill="#fef3c7"/>`;
const tail = (x: number, y: number, w = 5) => `<path d="M${x} ${y}h${w}v-3h-${w - 1}z" fill="#ff3b3b"/>`;
const door = (...xs: number[]) => xs.map(x => `<path d="M${x} 20v13" ${line}/>`).join("");
const sill = (a: number, b: number) => `<path d="M${a} 34.5h${b - a}" stroke="#000" stroke-opacity=".45" stroke-width="2"/>`;

export const CAR_ICONS: Shape[] = [
  // ---------- muscle and sports ----------
  { id: "charger", label: "Dodge Charger", group: "Muscle and sports", emoji: "🚗",
    body: "M5 33L5 24Q5 20 9 19L25 17.5Q35 9.5 46 9H61Q70 9.5 79 17.5L106 20Q114 21 115 26V33Q115 36 112 36H8Q5 36 5 33Z",
    glass: "M31 17.5Q39 11.5 47 11.3H53V18.3ZM56 11.3H61Q67 11.5 74.5 18.5L56 18.4Z", wheels: [26, 94, 8.4],
    extra: `${tail(5, 25, 9)}${head(115, 25, 8)}${door(54.5, 38)}<path d="M36 27Q55 22 78 25" ${line}/><path d="M83 17.6l12 1.4" stroke="#000" stroke-opacity=".5" stroke-width="2"/>${sill(37, 83)}` },
  { id: "challenger", label: "Dodge Challenger", group: "Muscle and sports", emoji: "🚗",
    body: "M5 33V22Q5 19 9 18.5L24 17.5Q32 9.5 43 9H57Q67 9.5 75 17.5L109 19Q115 19.5 115 24V33Q115 36 112 36H8Q5 36 5 33Z",
    glass: "M33 17.8Q38 11.5 45 11.3H57Q64 11.8 70.5 18.4Z", wheels: [25, 95, 8.6],
    extra: `${tail(5, 24, 8)}<circle cx="111.5" cy="23.5" r="2.2" fill="#fef3c7"/>${door(66)}<path d="M8 22H60M8 24.5H60" stroke="#fff" stroke-opacity=".55" stroke-width="1.2"/><path d="M80 17.6h13v-1.8h-10z" fill="${dark}"/>${sill(36, 84)}` },
  { id: "mustang", label: "Ford Mustang", group: "Muscle and sports", emoji: "🚗",
    body: "M6 32L5 23Q5 20 9 19L22 17Q34 9.5 47 9.3Q61 9.3 72 18L104 20.5Q113 21.5 115 27L114.5 33Q114 36 111 36H9Q6 36 6 32Z",
    glass: "M35 16.8Q42 11.6 49 11.5Q59 11.6 67.5 18.6L38 18.2Z", wheels: [25, 93, 8.4],
    extra: `<path d="M6 21.5h1.8v4H6zM8.6 21.5h1.8v4H8.6zM11.2 21.5H13v4h-1.8z" fill="#ff3b3b"/>${head(114, 25.5, 7)}${door(64)}<path d="M34 27l6 3.5H66" ${line}/><path d="M6 19l12-3.5" stroke="@c" stroke-width="1.8"/>${sill(36, 82)}` },
  { id: "camaro", label: "Chevy Camaro", group: "Muscle and sports", emoji: "🚗",
    body: "M6 32L5 22Q6 19 10 18.5L25 17Q36 10.5 48 10.2Q61 10.3 72 18.4L106 20.5Q114 21.5 115 27V33Q115 36 112 36H9Q6 36 6 32Z",
    glass: "M40 17Q45 12.6 51 12.5Q60 12.6 67.5 18.7L41 18.4Z", wheels: [25, 94, 8.8],
    extra: `${tail(6, 24, 7)}${head(115, 25, 9)}${door(65)}<path d="M33 21l4 5M36.5 20.6l4 5" ${line}/><path d="M6 18.5l3-3.6h11l2 2.4" fill="${dark}"/>${sill(37, 82)}` },
  { id: "corvette", label: "Corvette", group: "Muscle and sports", emoji: "🏎️",
    body: "M6 31L5 20Q6 17.5 10 17.5L31 16Q45 9.8 58 10Q71 10.6 82 19L106 24Q115 26.5 116 31V33.5Q115 36 112 36H10Q6 36 6 31Z",
    glass: "M50 17.5L55 12.4Q60 12 65 13Q71 14.8 76.5 19.4L52 19.4Z", wheels: [24, 94, 8.6],
    extra: `${tail(6, 23, 7)}${head(112, 28, 10)}<path d="M47 12.8L41 20l4 9 5-9z" fill="${dark}"/><path d="M4 17.6V14.4H20L22 16.6" fill="none" stroke="@c" stroke-width="2"/><path d="M50 29Q62 23 80 27" ${line}/>${sill(36, 82)}` },
  { id: "viper", label: "Dodge Viper", group: "Muscle and sports", emoji: "🏎️",
    body: "M6 31L6 22Q7 19 11 18.5L22 17Q31 10.5 41 10.5Q50 10.8 58 18L98 20.5Q112 22 116 30V33Q115 36 112 36H9Q6 36 6 31Z",
    glass: "M32 17Q37 13 42 12.8Q48 13 53.5 18.6L33 18.6Z", wheels: [22, 94, 8.8],
    extra: `${tail(6, 24, 6)}${head(113, 27, 9)}${door(54)}<path d="M66 21.5L62 31h7l5-9.6z" fill="${dark}"/>${sill(34, 82)}` },
  { id: "m3", label: "BMW M3", group: "Muscle and sports", emoji: "🚗",
    body: "M6 32L5.5 22Q6 18.5 10 18L24 17Q35 9.3 47 8.8H58Q69 9.4 78 17.8L104 20Q113 21 114.5 26V33Q114 36 111 36H9Q6 36 6 32Z",
    glass: "M30 17.6L33 15.4Q41 11.2 47 11H51V18H31ZM54 11H58Q66 11.6 73.5 18.4L54 18.2Z", wheels: [25, 94, 8.6],
    extra: `<path d="M33.5 11.6Q41 8.9 47 8.8H58Q64 9 69.5 11.7L58 10.6H47Q40 10.6 33.5 11.6Z" fill="${dark}"/>${tail(6, 23.5, 8)}${head(112, 24.5, 9)}<path d="M112.5 25.5h2.4v6h-2.4z" fill="${dark}"/>${door(52.5, 36)}<path d="M80 24h5v2.4h-6z" fill="${dark}"/><path d="M8 17.6l8-2" stroke="@c" stroke-width="1.6"/>${sill(36, 82)}` },
  { id: "m5", label: "BMW M5", group: "Muscle and sports", emoji: "🚗",
    body: "M4 32L3.5 22Q4 19 8 18.4L23 17.2Q33 9.4 46 9H61Q72 9.5 82 17.8L107 20Q116 21 117 26V33Q116.5 36 113 36H8Q4 36 4 32Z",
    glass: "M28.5 17.6L32 15.2Q39 11.4 46 11.2H53V18.2H29ZM56 11.2H61Q69 11.6 77.5 18.5L56 18.3Z", wheels: [24, 96, 8.8],
    extra: `${tail(4, 24, 9)}${head(114.5, 24.5, 10)}<path d="M115 25.5h2v6h-2z" fill="${dark}"/><path d="M29 18.8H78" stroke="#e5e7eb" stroke-opacity=".8" stroke-width=".9"/>${door(54.5, 37)}<path d="M9 26Q55 22 106 26" ${line}/><path d="M83 27.5h6l-1 2h-5z" fill="${dark}"/>${sill(35, 84)}` },
  { id: "audi-rs", label: "Audi RS", group: "Muscle and sports", emoji: "🚗",
    body: "M5 32L4.5 21Q6 18 10 17.6L16 17Q32 9.2 48 9H58Q70 9.4 80 18L106 20.4Q114 21.4 115.5 26V33Q115 36 112 36H9Q5 36 5 32Z",
    glass: "M25 17.2Q37 11.4 48 11.2H52V18.3H26ZM55 11.2H58Q67 11.6 75.5 18.6L55 18.4Z", wheels: [25, 95, 9],
    extra: `<path d="M5 20.5h11v1.8H5z" fill="#ff3b3b"/><path d="M113 23.6h-9l-2-1.9h9z" fill="#e0f2fe"/><path d="M111 25.5h4.5l-.5 7h-5z" fill="${dark}"/>${door(53.5, 37)}<path d="M15 24H38M80 25H106" ${line}/>${sill(37, 83)}` },
  { id: "audi-r8", label: "Audi R8", group: "Muscle and sports", emoji: "🏎️",
    body: "M6 31L6 21Q7 18 12 17.6L28 16.5Q43 9.6 56 9.6Q69 10 81 19.4L105 23Q115 25 116 30V33.5Q115 36 112 36H10Q6 36 6 31Z",
    glass: "M49 17.8V12.4Q53 11.8 57 11.8Q67 12.2 75.5 19.4L50 19.2Z", wheels: [24, 95, 8.8],
    extra: `<path d="M46.5 11.2L40 17.6 37.5 33H45L48 18z" fill="#d1d5db"/><path d="M46.5 11.2L40 17.6 37.5 33H45L48 18z" fill="#000" fill-opacity=".18"/>${tail(6, 24, 7)}<path d="M112 28h-9l-3-2.4h9z" fill="#e0f2fe"/>${sill(46, 83)}` },
  { id: "porsche", label: "Porsche 911", group: "Muscle and sports", emoji: "🏎️",
    body: "M6 31Q4.5 24 11 20.5Q29 9.3 50 9Q64 9 76 18.6L96 20Q110 20.6 114.5 28V33Q114 36 111 36H9Q6 36 6 31Z",
    glass: "M30 17.6Q40 11.4 50 11.3H53V19H29ZM56 11.4Q64 12.4 71.5 19.2L56 19Z", wheels: [24, 93, 8.6],
    extra: `<path d="M6 25h9v1.8H6z" fill="#ff3b3b"/><circle cx="107.5" cy="24.6" r="2.8" fill="#fef3c7" stroke="#000" stroke-opacity=".3"/><path d="M8 20.4l7-3.4" stroke="@c" stroke-width="2"/>${door(70)}${sill(35, 82)}` },
  { id: "gtr", label: "Nissan GT-R", group: "Muscle and sports", emoji: "🏎️",
    body: "M6 32V21Q7 18.5 11 18.2L22 17.5Q35 9.6 47 9.2H56Q67 9.8 77 18L103 20Q112 21 115 27V33Q114 36 111 36H9Q6 36 6 32Z",
    glass: "M34 17.4L43 12Q47 11.5 51 11.5H56Q64 12 72 18.6L36 18.4Z", wheels: [25, 94, 8.8],
    extra: `<path d="M5 13.4H21M9 13.4V18M17 13.4V17.6" stroke="@c" stroke-width="2.2" fill="none"/><circle cx="8.6" cy="23" r="1.9" fill="#ff3b3b"/><circle cx="13.6" cy="23" r="1.9" fill="#ff3b3b"/>${head(112, 25.5, 8)}${door(68)}<path d="M81 24l6 .6-1 4-4-.4z" fill="${dark}"/>${sill(36, 82)}` },
  { id: "supra", label: "Toyota Supra", group: "Muscle and sports", emoji: "🏎️",
    body: "M6 31L5 20Q8 16 13 17Q22 17.6 28 15.5Q38 9.6 48 9.6Q59 9.8 68 18.4L98 20.4Q112 22 116 30V33Q115 36 112 36H10Q6 36 6 31Z",
    glass: "M35 17Q42 12 48.5 11.9Q56 12 63.5 18.8L36 18.4Z", wheels: [25, 94, 8.8],
    extra: `${tail(6, 23.5, 7)}${head(113, 27.5, 10)}${door(63)}<path d="M34 24Q50 32 66 29" ${line}/><path d="M72 22l7 1-3 3.5-5-1z" fill="${dark}"/>${sill(37, 82)}` },
  { id: "wrx", label: "Subaru WRX", group: "Muscle and sports", emoji: "🚗",
    body: "M7 32L6.5 21Q7 18.5 11 18L25 17Q35 8.6 47 8.2H58Q69 8.8 78 17.4L103 20Q111 21 113 26V33Q112.5 36 110 36H10Q7 36 7 32Z",
    glass: "M31 17Q39 10.8 47 10.6H51V17.8H31ZM54 10.6H58Q66 11 73 18L54 17.9Z", wheels: [26, 93, 8.4],
    extra: `<path d="M5 10.6H23M9 10.6L12 18M18 10.6L20 17.6" stroke="@c" stroke-width="2.2" fill="none"/>${tail(7, 24, 7)}${head(111, 25, 8)}<path d="M81 17.8l3-2.8h8l2 4z" fill="${dark}"/>${door(52.5, 37)}${sill(37, 82)}` },

  // ---------- everyday ----------
  { id: "sedan", label: "Sedan", group: "Everyday", emoji: "🚗",
    body: "M7 32V23Q7 19.5 11 19L25 17.6Q35 8.4 47 8H59Q70 8.6 80 18L103 20.5Q111 21.5 112 26V33Q112 36 109 36H10Q7 36 7 32Z",
    glass: "M31 17.4Q39 10.6 47 10.4H52V18H31ZM55 10.4H59Q67 11 75 18.4L55 18.2Z", wheels: [27, 92, 8],
    extra: `${tail(7, 24.5, 6)}${head(110, 25, 7)}${door(53.5, 37)}${sill(37, 82)}` },
  { id: "coupe", label: "Coupe", group: "Everyday", emoji: "🚗",
    body: "M7 32V22.5Q7 19.5 11 19L23 17.6Q36 9.2 48 9Q61 9.2 72 18.4L102 20.6Q111 21.6 112.5 27V33Q112 36 109 36H10Q7 36 7 32Z",
    glass: "M31 17.6Q41 11.4 49 11.3Q59 11.5 67.5 18.8L32 18.4Z", wheels: [26, 92, 8.2],
    extra: `${tail(7, 24, 6)}${head(110.5, 25.5, 7)}${door(65)}${sill(37, 81)}` },
  { id: "hatch", label: "Hatchback", group: "Everyday", emoji: "🚗",
    body: "M12 32L11.5 21Q12 17 15 14L19 9.8Q21 8 25 8H55Q66 8.4 76 18L99 20.4Q107 21.4 108.5 26V33Q108 36 105 36H15Q12 36 12 32Z",
    glass: "M18 17.8L22.5 11.6Q24 10.4 26 10.4H46V18ZM49 10.4H55Q63 10.8 71 18.3L49 18.1Z", wheels: [28, 89, 8],
    extra: `<path d="M12 23v-6l3-2.6V23z" fill="#ff3b3b"/><path d="M17 8.6l-5-.8" stroke="@c" stroke-width="2"/>${head(106.5, 25, 7)}${door(47.5)}${sill(38, 79)}` },
  { id: "wagon", label: "Wagon", group: "Everyday", emoji: "🚗",
    body: "M7 32V21Q7 18 9 16L15 9.6Q16.5 8 20 8H58Q69 8.6 79 18L103 20.4Q111 21.4 112 26V33Q112 36 109 36H10Q7 36 7 32Z",
    glass: "M13 17.6L18.5 11.4Q19.6 10.4 21 10.4H32V17.8ZM35 10.4H52V18H35ZM55 10.4H58Q66 11 74 18.4L55 18.2Z", wheels: [26, 92, 8],
    extra: `<path d="M18 6.4H58" stroke="#9ca3af" stroke-width="1.6"/><path d="M7 25v-7l3-2.4V25z" fill="#ff3b3b"/>${head(110, 25, 7)}${door(53.5, 33.5)}${sill(36, 82)}` },
  { id: "minivan", label: "Minivan", group: "Everyday", emoji: "🚐",
    body: "M7 32V17Q7.5 11 12 7.4Q14 6 18 6H62Q76 6.4 91 18.5L105 21Q112 22 113 27V33Q112.5 36 110 36H10Q7 36 7 32Z",
    glass: "M12 17L15.5 9.8Q16.5 8.6 18.5 8.6H33V17.2ZM36 8.6H58V17.4H36ZM61 8.6Q73 9 85 18L61 17.6Z", wheels: [25, 93, 8],
    extra: `<path d="M7 25v-9l2.6-2V25z" fill="#ff3b3b"/>${head(111, 25.5, 7)}${door(34.5, 59.5)}<path d="M10 21H58" ${line}/>${sill(35, 83)}` },
  { id: "suv", label: "SUV", group: "Everyday", emoji: "🚙",
    body: "M8 31V18Q8 15 10 12.6L14 7.4Q15.5 5.6 19 5.6H60Q70 6 79 16.4L103 18.4Q110 19.4 111 24V32Q111 35 108 35H11Q8 35 8 31Z",
    glass: "M13.5 15.4L17.5 9.4Q18.6 8.2 20 8.2H32V15.6ZM35 8.2H53V15.8H35ZM56 8.2H60Q67 8.6 74 16.2L56 16Z", wheels: [27, 91, 9],
    extra: `<path d="M17 4H60" stroke="#9ca3af" stroke-width="1.8"/><path d="M8 24v-8l3-2V24z" fill="#ff3b3b"/>${head(109, 23.5, 7)}<path d="M54.5 17v14M33.5 17v14" ${line}/>${sill(38, 80)}` },
  { id: "audi-q", label: "Audi SUV", group: "Everyday", emoji: "🚙",
    body: "M8 31V19Q8 16 11 13.6L20 7.4Q22 6 26 6H58Q69 6.4 79 16.8L104 18.8Q111 19.8 112 24V32Q112 35 109 35H11Q8 35 8 31Z",
    glass: "M17 15.6L24 9.8Q25.6 8.6 28 8.6H34V16H17ZM37 8.6H53V16.2H37ZM56 8.6H58Q66 9 74 16.6L56 16.4Z", wheels: [27, 92, 9.2],
    extra: `<path d="M24 4.4H58" stroke="#d1d5db" stroke-width="1.6"/><path d="M8 18.6h12v2H8z" fill="#ff3b3b"/><path d="M110.5 22h-9l-2-2h9z" fill="#e0f2fe"/><path d="M107.6 23.5h4.4v7.5h-5z" fill="${dark}"/><path d="M54.5 17v14M35.5 17v14" ${line}/>${sill(38, 81)}` },

  // ---------- big and adventure ----------
  { id: "jeep", label: "Jeep", group: "Big and adventure", emoji: "🚙",
    body: "M12 30V17Q12 15.6 13.4 15.6L15 6.4Q15.3 5 17 5H61Q63 5 64 6.4L71 16L104 17Q107 17.2 107 20V29H100L97 24H82L78 33H42L38 24H24L20 32H14Q12 32 12 30Z",
    glass: "M18 8H36V15.4H17ZM39 8H58L59 15.6H39ZM61.4 8.6L67 15.8H62.4Z", wheels: [31, 90, 10],
    back: `<rect x="5" y="13" width="6.5" height="17" rx="2.6" fill="#2b2f3d" stroke="#5b6275" stroke-width=".8"/>`,
    extra: `<circle cx="104" cy="21.4" r="2.4" fill="#fef3c7"/><path d="M12 19h2v5h-2z" fill="#ff3b3b"/><path d="M60 16.6V32M38 17v7" ${line}/><path d="M98 30h13" stroke="${dark}" stroke-width="3.4"/><path d="M42 34h36" stroke="${dark}" stroke-width="2.4"/>` },
  { id: "bronco", label: "Ford Bronco", group: "Big and adventure", emoji: "🚙",
    body: "M11 30V17Q11 15.4 12.6 15L15 7Q15.6 5.2 18 5.2H60Q63 5.4 65 7.6L72 15.6L103 16.4Q109 17 109 21V31Q109 33 107 33H13Q11 33 11 30Z",
    glass: "M17.5 8H40V15H16ZM43 8H59Q61 8.2 62 9.4L67 15.4H43Z", wheels: [29, 91, 9.8],
    back: `<rect x="4.6" y="12.6" width="6.5" height="16.4" rx="2.6" fill="#2b2f3d" stroke="#5b6275" stroke-width=".8"/>`,
    extra: `<path d="M15 5.2H61l2 1.6H14.6z" fill="#fff" fill-opacity=".85"/><circle cx="105.6" cy="21" r="2.4" fill="#fef3c7"/><path d="M11 18.5h2.2v6H11z" fill="#ff3b3b"/><path d="M63.5 16v15M41.5 16v15" ${line}/><path d="M104 31h8" stroke="${dark}" stroke-width="3.4"/>${sill(41, 79)}` },
  { id: "pickup", label: "Pickup", group: "Big and adventure", emoji: "🛻",
    body: "M4 31V18Q4 16.6 5.4 16.6H42L45 7.4Q45.8 5.8 48 5.8H67Q72 6 76 11L80.5 16.6L107 18Q114 18.6 114.5 23V32Q114 35 111 35H7Q4 35 4 31Z",
    glass: "M47 15.8L49 8.4H57.4V16ZM60 8.4H67Q70 8.6 73 12.2L76 16.2H60Z", wheels: [24, 95, 9.4],
    extra: `<path d="M4 18.4h2.4v7H4z" fill="#ff3b3b"/>${head(113, 23, 7)}<path d="M43 17.6V32M58.7 17.6V32M80 18v13" ${line}/><path d="M5 19.6H42" stroke="#000" stroke-opacity=".3" stroke-width="1.6"/>${sill(35, 84)}` },
  { id: "truck", label: "Lifted truck", group: "Big and adventure", emoji: "🛻",
    body: "M4 26V13.4Q4 12 5.4 12H42L45 3.4Q45.8 2 48 2H67Q72 2.2 76 7L80.5 12L107 13.4Q114 14 114.5 18V27Q114 30 111 30H7Q4 30 4 26Z",
    glass: "M47 11.2L49 4.6H57.4V11.4ZM60 4.6H67Q70 4.8 73 8.2L76 11.6H60Z", wheels: [24, 95, 11],
    extra: `<path d="M4 14h2.4v7H4z" fill="#ff3b3b"/>${head(113, 18.6, 7)}<path d="M43 13V27M58.7 13V27M80 13.4v13" ${line}/><path d="M50 1h16" stroke="#facc15" stroke-width="2"/><path d="M37 31.5h45" stroke="${dark}" stroke-width="2.4"/>` },
  { id: "van", label: "Van", group: "Big and adventure", emoji: "🚐",
    body: "M5 31V6Q5 3 8 3H75Q82 3 86 8L94 18L108 20.4Q114 21.6 114.5 26V32Q114 35 111 35H8Q5 35 5 31Z",
    glass: "M66 6.4H75Q79.6 6.6 82.6 10.4L88 17.6H66ZM42 6.4H61V16H42Z", wheels: [24, 95, 8.6],
    extra: `<path d="M5 17h2.2v9H5z" fill="#ff3b3b"/>${head(112.5, 25.6, 7)}<path d="M63.5 6V32M40 6V32" ${line}/><path d="M10 21H62" ${line}/>${sill(34, 85)}` },
  { id: "rv", label: "RV / camper", group: "Big and adventure", emoji: "🚐",
    body: "M4 31V4Q4 1.6 6.4 1.6H88Q93 1.6 93 5.4V10L100 19L109 21Q114.5 22 115 26V32Q115 35 112 35H7Q4 35 4 31Z",
    glass: "M12 7H30V15.6H12ZM52 7H64V15.6H52ZM78 11H90.4L96 18.8H78Z", wheels: [27, 97, 8.4],
    extra: `<path d="M37 7.4h10V33H37z" ${line}/><path d="M4 23H70L82 19.6H98" stroke="#fff" stroke-opacity=".75" stroke-width="2.4" fill="none"/><path d="M4 24.6h2.2v6H4z" fill="#ff3b3b"/>${head(113, 25.8, 6)}${sill(37, 86)}` },
  { id: "motorcycle", label: "Motorcycle", group: "Big and adventure", emoji: "🏍️",
    body: "M30 19Q38 15 47 17.6Q54 11 66 12.6Q74 13.6 76 19L70 25Q60 28 48 25Q38 21 30 21Z",
    glass: "M77 9.6L84 6.4L82 13Z", wheels: [27, 91, 10.4],
    back: `<path d="M27 29.6L52 27L64 29L72 18M80 9L91 29.6" stroke="#9ca3af" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
    extra: `<path d="M48 25H68L64 34H50Z" fill="${dark}"/><path d="M50 33.4H22" stroke="#d1d5db" stroke-width="2.6" stroke-linecap="round"/><path d="M29 18.4Q38 13.6 48 17.4" stroke="${dark}" stroke-width="3.4" fill="none" stroke-linecap="round"/><path d="M73 8.6L81 9.4" stroke="${dark}" stroke-width="2.6" stroke-linecap="round"/><circle cx="83.6" cy="14.6" r="2.8" fill="#fef3c7"/>` },
];

export const carIcon = (id: string | null | undefined) => CAR_ICONS.find(c => c.id === id) ?? CAR_ICONS.find(c => c.id === "sedan")!;
const hex = (c: string | null | undefined, fallback: string) => (/^#[0-9a-f]{6}$/i.test(c ?? "") ? c! : fallback);

/** One car as SVG text. Colors are checked here, so whatever is in the database can't add markup. */
export function carSvg(car: { icon?: string | null; color?: string | null; rims?: string | null }): string {
  const s = carIcon(car.icon), paint = hex(car.color, "#a855f7"), rims = hex(car.rims, "#c7ccd6");
  const [a, b, r] = s.wheels, y = 41.4 - r;
  const wheel = (x: number) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#0b0c12" stroke="#4b5163" stroke-width="1"/><circle cx="${x}" cy="${y}" r="${r * 0.62}" fill="${rims}"/><path d="M${x - r * 0.55} ${y}h${r * 1.1}M${x} ${y - r * 0.55}v${r * 1.1}" stroke="#0b0c12" stroke-opacity=".55" stroke-width="1.5"/><circle cx="${x}" cy="${y}" r="${r * 0.18}" fill="#0b0c12"/>`;
  const arch = (x: number) => (s.id === "motorcycle" ? "" : `<circle cx="${x}" cy="${y}" r="${r + 1.7}" fill="#0b0c12"/>`);
  return `<svg viewBox="0 0 120 43" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">${s.back ?? ""}` +
    `<path d="${s.body}" fill="${paint}" stroke="#fff" stroke-opacity=".4" stroke-width=".9" stroke-linejoin="round"/>` +
    `<path d="${s.glass}" fill="#0f1a2b" stroke="#fff" stroke-opacity=".28" stroke-width=".6" stroke-linejoin="round"/>${(s.extra ?? "").replaceAll("@c", paint)}${arch(a)}${arch(b)}${wheel(a)}${wheel(b)}</svg>`;
}
