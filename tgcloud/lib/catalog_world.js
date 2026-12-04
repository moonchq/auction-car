// catalog_world.js — 8 контейнеров новых популярных машин (по 50, в России 35 — только российские марки).
// Редкость — по эксклюзивности модели (см. EXCLUSIVE). Марка в названии чуть изменена, модель узнаётся.
// Строка: [реальная модель (для поиска 3D), редкость, л.с., кузов, заводская цена $, keep?]
// Цена машины — заводская (MSRP); цена контейнера — такая, что 60 % обычных дешевле него.
// keep — id машины старого каталога, которая становится этой моделью (у игроков она остаётся).

const BRAND = {
  Toyota: 'Toyoda', Honda: 'Hondo', Nissan: 'Nisan', Mazda: 'Matsda', Mitsubishi: 'Mitsubisi', Subaru: 'Subara', Suzuki: 'Suzuky', Lexus: 'Lexxus',
  Ford: 'Forde', Chevrolet: 'Chevrolay', Dodge: 'Dodje', Jeep: 'Jip', RAM: 'RAMM', GMC: 'GMS', Tesla: 'Tezla', Chrysler: 'Chrisler', Buick: 'Buik',
  Cadillac: 'Kadillac', Lincoln: 'Linkoln', Shelby: 'Shelbi', Hennessey: 'Henessi',
  Fiat: 'Fiatt', 'Alfa Romeo': 'Alpha Romio', Lancia: 'Lanchia', Abarth: 'Abart', Maserati: 'Mazerati', Ferrari: 'Ferari', Lamborghini: 'Lamborgini', Pagani: 'Pagany',
  Lada: 'Lado', Austin: 'Ostin', UAZ: 'UAS', GAZ: 'GAS', Moskvich: 'Moskvych', Aurus: 'Aurous', Marussia: 'Marusya', ZIL: 'Zill', VAZ: 'VAS', ZIS: 'ZYS', Kamaz: 'Kamas', ZAZ: 'ZAS',
  BYD: 'BYDD', Geely: 'Jeely', Chery: 'Cherri', Jetour: 'Jetur', Haval: 'Havall', 'Great Wall': 'Grate Wall', Changan: 'Changann', Omoda: 'Omodo', Exeed: 'Exid',
  MG: 'EM-G', Wuling: 'Wulin', Tank: 'Tanc', 'Li Auto': 'Li Avto', NIO: 'Neo', Xpeng: 'Xpen', Hongqi: 'Hongchi', Zeekr: 'Zeekar', Xiaomi: 'Xiaomy',
  Denza: 'Denzza', Yangwang: 'Yanvang',
  Peugeot: 'Pejo', Renault: 'Reno', Citroen: 'Sitroen', DS: 'D.S.', Alpine: 'Alpin', Bugatti: 'Bugati',
  Kia: 'Kiya', Hyundai: 'Hyundei', Skoda: 'Shkoda', Seat: 'Siat', Cupra: 'Kupra', Volvo: 'Volva', Mini: 'Minny', 'Land Rover': 'Land Rovar',
  'Range Rover': 'Range Rovar', Jaguar: 'Jaguarr', Dacia: 'Dachia', Polestar: 'Polstar', Genesis: 'Jenesis', Lotus: 'Lotos', 'Aston Martin': 'Aston Martyn',
  Bentley: 'Bentli', 'Rolls-Royce': 'Rols-Rois', McLaren: 'McLaran', Koenigsegg: 'Konigseg', Rimac: 'Rimak',
  Volkswagen: 'Folkswagen', Audi: 'Audy', BMW: 'BMV', 'Mercedes-Benz': 'Mersedes-Bens', 'Mercedes-AMG': 'Mersedes-AMX',
  'Mercedes-Maybach': 'Mersedes-Maibax', Porsche: 'Porshe', Opel: 'Opal', Lucid: 'Lusid', Rivian: 'Rivyan', SSC: 'S.S.C.', Czinger: 'Tsinger',
  Saleen: 'Salin', Evolute: 'Evolut', Tenet: 'Tennet', Solaris: 'Solarys', Neta: 'Netta', GAC: 'G.A.C.', Avatr: 'Avatar', Dongfeng: 'Dongfen',
  Leapmotor: 'Lipmotor', Ora: 'Orra', BAIC: 'Baik', Lynk: 'Link', Aito: 'Ayto', Voyah: 'Voyya', IZh: 'IJ', LuAZ: 'LUAS',
};
export function gameName(model) {
  for (const [b, f] of Object.entries(BRAND).sort((a, c) => c[0].length - a[0].length)) if (model.startsWith(b + ' ')) return f + model.slice(b.length);
  return model;
}

export const WORLD = {
  // id контейнера: { flag, country, base (первый id новых машин), cars: [модель, редкость, л.с., кузов, заводская цена $, keep] }
  1: { flag: 'jp', country: 'Япония', base: 200, cars: [
    ['Toyota Corolla', 'common', 169, 'sedan', 22500, 1], ['Toyota Camry', 'common', 225, 'sedan', 28400, 2], ['Toyota RAV4', 'common', 203, 'suv', 28800, 3],
    ['Honda Fit', 'common', 118, 'hatch', 18000], ['Honda CR-V', 'common', 190, 'suv', 30850], ['Toyota Yaris Cross', 'common', 116, 'suv', 24000],
    ['Nissan Qashqai', 'common', 158, 'suv', 29500], ['Mazda CX-5', 'common', 187, 'suv', 29300], ['Mazda 3', 'common', 191, 'hatch', 24150],
    ['Toyota C-HR', 'common', 138, 'suv', 25500], ['Toyota Prius', 'common', 194, 'hatch', 28000], ['Honda Accord', 'common', 192, 'sedan', 28300],
    ['Toyota Highlander', 'common', 265, 'suv', 39900], ['Nissan X-Trail', 'common', 201, 'suv', 29230], ['Nissan Juke', 'common', 114, 'suv', 24000],
    ['Nissan Leaf', 'common', 147, 'hatch', 28140], ['Honda HR-V', 'common', 158, 'suv', 24900], ['Subaru Outback', 'common', 182, 'wagon', 29995],
    ['Subaru Forester', 'common', 180, 'suv', 28895], ['Mitsubishi Outlander', 'common', 181, 'suv', 28595], ['Suzuki Swift', 'common', 82, 'hatch', 17000],
    ['Suzuki Jimny', 'common', 101, 'suv', 22000], ['Toyota Corolla Cross', 'common', 169, 'suv', 24135], ['Nissan Altima', 'common', 188, 'sedan', 26370],
    ['Honda Jazz', 'common', 121, 'hatch', 19500], ['Nissan Ariya', 'common', 238, 'suv', 39770], ['Subaru Crosstrek', 'common', 152, 'suv', 25195],
    ['Mitsubishi Eclipse Cross', 'common', 152, 'suv', 26990], ['Toyota Sienna', 'common', 245, 'van', 38950], ['Nissan Kicks', 'common', 141, 'suv', 21830],
    ['Toyota GR86', 'rare', 228, 'coupe', 29300, 4], ['Toyota GR Supra', 'rare', 382, 'coupe', 46440, 5], ['Toyota GR Yaris', 'rare', 300, 'hatch', 38000],
    ['Honda Civic Type R', 'rare', 315, 'hatch', 44890], ['Nissan Z', 'rare', 400, 'coupe', 42210], ['Subaru WRX', 'rare', 271, 'sedan', 32735],
    ['Toyota Land Cruiser 300', 'rare', 409, 'suv', 89665], ['Lexus RX', 'rare', 275, 'suv', 49950], ['Lexus RC F', 'rare', 472, 'coupe', 67400],
    ['Mazda MX-5', 'rare', 181, 'roadster', 29330], ['Toyota GR Corolla', 'rare', 300, 'hatch', 36500], ['Lexus ES', 'rare', 203, 'sedan', 41890],
    ['Mitsubishi Lancer Evolution X', 'rare', 291, 'sedan', 34995], ['Subaru BRZ', 'rare', 228, 'coupe', 30195], ['Lexus LC 500', 'epic', 471, 'coupe', 99350, 6],
    ['Nissan GT-R', 'epic', 565, 'super', 121090], ['Honda NSX', 'epic', 600, 'super', 171495], ['Toyota Century', 'epic', 406, 'suv', 170000],
    ['Lexus LFA', 'mythic', 553, 'super', 375000, 7], ['Nissan GT-R Nismo', 'mythic', 600, 'super', 221090, 8],
    // добавлены (миграция 56)
    ['Toyota Supra A80', 'rare', 320, 'coupe', 120000, 250], ['Nissan Skyline GT-R R34', 'epic', 280, 'coupe', 300000, 251], ['Mazda RX-7', 'rare', 280, 'coupe', 70000, 252],
    ['Honda S2000', 'common', 240, 'roadster', 50000, 253],
  ] },
  2: { flag: 'de', country: 'Германия', base: 101, cars: [
    ['Volkswagen Golf', 'common', 150, 'hatch', 28000, 9], ['Volkswagen Polo', 'common', 95, 'hatch', 22000, 10], ['Volkswagen Tiguan', 'common', 150, 'suv', 30000, 11],
    ['BMW X5', 'common', 375, 'suv', 66000], ['Volkswagen Passat', 'common', 150, 'wagon', 40000], ['Volkswagen ID.4', 'common', 204, 'suv', 40000],
    ['Volkswagen T-Cross', 'common', 115, 'suv', 24000], ['BMW i4', 'common', 335, 'sedan', 53000], ['BMW X6', 'common', 375, 'suv', 74000],
    ['Audi A3', 'common', 150, 'hatch', 36000], ['Audi A4', 'common', 204, 'sedan', 42000], ['Audi A6', 'common', 265, 'sedan', 58000],
    ['Audi Q3', 'common', 150, 'suv', 40000], ['Audi Q5', 'common', 265, 'suv', 46000], ['Audi Q4 e-tron', 'common', 204, 'suv', 50000],
    ['Audi A1', 'common', 116, 'hatch', 26000], ['BMW 1 Series', 'common', 136, 'hatch', 35000], ['BMW 2 Series Gran Coupe', 'common', 178, 'sedan', 40000],
    ['BMW 3 Series', 'common', 255, 'sedan', 45000], ['BMW 5 Series', 'common', 255, 'sedan', 58000], ['BMW X1', 'common', 241, 'suv', 41000],
    ['BMW X3', 'common', 255, 'suv', 50000], ['Mercedes-Benz EQE', 'common', 288, 'sedan', 75000], ['Mercedes-Benz C-Class', 'common', 255, 'sedan', 47000],
    ['Mercedes-Benz E-Class', 'common', 255, 'sedan', 63000], ['Mercedes-Benz CLA', 'common', 221, 'sedan', 43000], ['Mercedes-Benz GLA', 'common', 221, 'suv', 42000],
    ['Mercedes-Benz GLC', 'common', 255, 'suv', 50000], ['Opel Corsa', 'common', 100, 'hatch', 20000], ['Opel Astra', 'common', 130, 'hatch', 28000],
    ['Volkswagen Golf GTI', 'rare', 245, 'hatch', 33000, 12], ['Volkswagen Golf R', 'rare', 333, 'hatch', 46000, 13], ['Audi RS3', 'rare', 400, 'sedan', 63000],
    ['Audi RS6', 'rare', 621, 'wagon', 125000], ['Audi Q8', 'rare', 335, 'suv', 74000], ['BMW M2', 'rare', 453, 'coupe', 63000],
    ['BMW M3', 'rare', 473, 'sedan', 77000], ['BMW M4', 'rare', 473, 'coupe', 79000], ['Mercedes-AMG A45', 'rare', 416, 'hatch', 60000],
    ['Mercedes-AMG C63', 'rare', 671, 'sedan', 85000], ['Mercedes-AMG GT', 'rare', 577, 'coupe', 100000], ['Mercedes-Benz G-Class', 'rare', 416, 'suv', 145000],
    ['Porsche Macan', 'rare', 261, 'suv', 63000], ['Porsche Cayenne', 'rare', 348, 'suv', 85000], ['BMW M5', 'epic', 717, 'sedan', 120000, 14],
    ['Porsche 911 Turbo S', 'epic', 640, 'coupe', 230000, 15], ['Audi R8', 'epic', 602, 'super', 160000], ['Mercedes-Maybach S-Class', 'epic', 621, 'sedan', 230000],
    ['Mercedes-AMG One', 'mythic', 1063, 'super', 2700000, 16], ['Porsche 918 Spyder', 'mythic', 887, 'super', 845000],
    // добавлены (миграция 56)
    ['Porsche 911 GT3 RS', 'epic', 525, 'super', 241300, 151], ['BMW M3 E30', 'rare', 238, 'coupe', 90000, 152], ['Volkswagen Beetle', 'common', 40, 'hatch', 15000, 153],
    ['Porsche Taycan Turbo S', 'rare', 761, 'sedan', 194900, 154],
  ] },
  3: { flag: 'us', country: 'США', base: 300, cars: [
    ['Tesla Model 3', 'common', 283, 'sedan', 38990, 17], ['Tesla Model Y', 'common', 299, 'suv', 44990, 18], ['Ford Explorer', 'common', 300, 'suv', 40000, 19],
    ['Jeep Wrangler', 'common', 285, 'suv', 32095], ['Jeep Grand Cherokee', 'common', 293, 'suv', 39995], ['Ford Bronco', 'common', 275, 'suv', 39630],
    ['Chevrolet Equinox', 'common', 175, 'suv', 28600], ['Ford Escape', 'common', 180, 'suv', 29495], ['Chevrolet Malibu', 'common', 160, 'sedan', 25600],
    ['Dodge Charger', 'common', 292, 'sedan', 33125], ['Ford Mustang Mach-E', 'common', 266, 'suv', 39995], ['Chevrolet Tahoe', 'common', 355, 'suv', 58195],
    ['Jeep Compass', 'common', 200, 'suv', 27995], ['Chrysler 300', 'common', 292, 'sedan', 34000], ['Chevrolet Traverse', 'common', 328, 'suv', 39995],
    ['Chevrolet Trax', 'common', 137, 'suv', 21495], ['Chevrolet Blazer', 'common', 228, 'suv', 35995], ['Dodge Durango', 'common', 293, 'suv', 39995],
    ['Chrysler Pacifica', 'common', 287, 'van', 40080], ['Ford Edge', 'common', 250, 'suv', 38995], ['Jeep Renegade', 'common', 177, 'suv', 25000],
    ['GMC Acadia', 'common', 328, 'suv', 43995], ['Ford Expedition', 'common', 400, 'suv', 55000], ['Chevrolet Cruze', 'common', 153, 'sedan', 18000],
    ['Ford Bronco Sport', 'common', 180, 'suv', 30215], ['Chevrolet Suburban', 'common', 355, 'suv', 61195], ['GMC Yukon', 'common', 355, 'suv', 60895],
    ['Ford Fusion', 'common', 175, 'sedan', 23170], ['Chevrolet Camaro', 'common', 335, 'coupe', 29100], ['Ford Focus', 'common', 160, 'hatch', 19000],
    ['Ford Mustang GT', 'rare', 480, 'coupe', 42495, 20], ['Ford Mustang Dark Horse', 'rare', 500, 'coupe', 59565, 21], ['Chevrolet Corvette Stingray', 'rare', 490, 'super', 68300],
    ['Chevrolet Camaro ZL1', 'rare', 650, 'coupe', 72395], ['Dodge Challenger SRT Hellcat', 'rare', 717, 'coupe', 69295], ['Tesla Model S', 'rare', 670, 'sedan', 74990],
    ['Tesla Model X', 'rare', 670, 'suv', 79990], ['Cadillac Escalade', 'rare', 420, 'suv', 89995], ['Cadillac CT5-V Blackwing', 'rare', 668, 'sedan', 91995],
    ['Lincoln Navigator', 'rare', 440, 'suv', 89995], ['Lucid Air', 'rare', 430, 'sedan', 71400], ['GMC Hummer EV', 'rare', 830, 'suv', 98845],
    ['Dodge Viper', 'rare', 645, 'super', 91990], ['Jeep Wrangler Rubicon 392', 'rare', 470, 'suv', 91000], ['Chevrolet Corvette Z06', 'epic', 670, 'super', 112700, 22],
    ['Ford GT', 'epic', 660, 'super', 500000, 23], ['Chevrolet Corvette ZR1', 'epic', 1064, 'super', 175000], ['Saleen S7', 'epic', 750, 'super', 585000],
    ['Hennessey Venom F5', 'mythic', 1817, 'super', 2100000, 24], ['SSC Tuatara', 'mythic', 1750, 'super', 1900000],
    // добавлены (миграция 56)
    ['Ford F-150 Raptor', 'rare', 450, 'suv', 78000, 350], ['Dodge Charger 1969', 'rare', 375, 'coupe', 150000, 351], ['Chevrolet Impala 1967', 'common', 275, 'sedan', 60000, 352],
    ['Tesla Cybertruck', 'rare', 845, 'suv', 100000, 353],
  ] },
  4: { flag: 'it', country: 'Италия', base: 400, cars: [
    ['Fiat 500', 'common', 70, 'hatch', 19000, 25], ['Fiat Idea', 'common', 95, 'van', 17000, 26], ['Alfa Romeo Tonale', 'common', 268, 'suv', 42000, 27],
    ['Alfa Romeo Giulia', 'common', 280, 'sedan', 44500], ['Lancia Stratos', 'common', 190, 'coupe', 90000], ['Abarth 595', 'common', 165, 'hatch', 27500],
    ['Fiat Argo', 'common', 109, 'hatch', 15500], ['Alfa Romeo Giulietta', 'common', 170, 'hatch', 28000], ['Fiat Punto', 'common', 105, 'hatch', 17500],
    ['Fiat Bravo', 'common', 120, 'hatch', 21000], ['Lancia Delta', 'common', 140, 'hatch', 26000], ['Fiat 126p', 'common', 24, 'hatch', 6000],
    ['Alfa Romeo 159', 'common', 200, 'sedan', 32000], ['Alfa Romeo Brera', 'common', 260, 'coupe', 38000], ['Fiat Linea', 'common', 115, 'sedan', 16500],
    ['Fiat 850 Spider', 'common', 52, 'roadster', 15000], ['Alfa Romeo 4C', 'common', 240, 'coupe', 66000], ['Fiat Punto Evo', 'common', 105, 'hatch', 17000],
    ['Fiat Stilo', 'common', 115, 'hatch', 18000], ['Alfa Romeo 147', 'common', 150, 'hatch', 24000], ['Lancia 037', 'common', 205, 'coupe', 120000],
    ['Fiat Tipo', 'common', 130, 'hatch', 22000], ['Ferrari California', 'common', 460, 'coupe', 192000], ['Fiat Barchetta', 'common', 130, 'roadster', 24000],
    ['Alfa Romeo Spider', 'common', 185, 'roadster', 33000], ['Alfa Romeo 166', 'common', 220, 'sedan', 36000], ['Abarth Punto', 'common', 165, 'hatch', 24000],
    ['Fiat Uno', 'common', 70, 'hatch', 9000], ['Fiat 500 Abarth', 'common', 135, 'hatch', 24000], ['Lancia Delta Integrale', 'common', 215, 'hatch', 60000],
    ['Maserati Levante', 'rare', 345, 'suv', 90000, 28], ['Maserati Quattroporte', 'rare', 424, 'sedan', 106000, 29], ['Maserati GranTurismo', 'rare', 490, 'coupe', 178000],
    ['Maserati MC20', 'rare', 621, 'super', 239000], ['Alfa Romeo Giulia Quadrifoglio', 'rare', 505, 'sedan', 81000], ['Lamborghini Urus', 'rare', 657, 'suv', 233000],
    ['Ferrari Roma', 'rare', 612, 'coupe', 247000], ['Ferrari Portofino', 'rare', 612, 'coupe', 225000], ['Ferrari Purosangue', 'rare', 715, 'suv', 400000],
    ['Lamborghini Huracan', 'rare', 631, 'super', 249000], ['Ferrari 296 GTB', 'rare', 819, 'super', 322000], ['Alfa Romeo 8C Competizione', 'rare', 450, 'coupe', 250000],
    ['Lamborghini Gallardo', 'rare', 552, 'super', 200000], ['Ferrari 458 Italia', 'rare', 562, 'super', 240000], ['Ferrari SF90 Stradale', 'epic', 986, 'super', 524000, 30],
    ['Lamborghini Revuelto', 'epic', 1001, 'super', 608000, 31], ['Ferrari 812 Superfast', 'epic', 789, 'super', 366000], ['Lamborghini Aventador SVJ', 'epic', 759, 'super', 517000],
    ['Ferrari LaFerrari', 'mythic', 950, 'super', 1420000, 32], ['Pagani Huayra', 'mythic', 791, 'super', 2800000],
    // добавлены (миграция 56)
    ['Ferrari F40', 'mythic', 478, 'super', 2500000, 450], ['Lamborghini Countach', 'epic', 455, 'super', 500000, 451], ['Fiat Multipla', 'common', 103, 'van', 20000, 452],
    ['Alfa Romeo Stelvio Quadrifoglio', 'rare', 510, 'suv', 90000, 453],
  ] },
  5: { flag: 'ru', country: 'Россия', base: 500, cars: [
    // только российские и советские марки; id закреплены (часть машин убрана из контейнера, их id не переиспользуются)
    ['Lada Granta', 'common', 90, 'sedan', 9500, 33], ['Lada Vesta', 'common', 106, 'sedan', 14000, 34], ['Lada Niva Legend', 'common', 83, 'suv', 11000, 35],
    ['Moskvich 6', 'common', 150, 'sedan', 26000, 501], ['UAZ Patriot', 'common', 150, 'suv', 21000, 503], ['UAZ Hunter', 'common', 135, 'suv', 15500, 504],
    ['Solaris HS', 'common', 123, 'sedan', 16500, 507], ['Lada Priora', 'common', 106, 'sedan', 8500, 508], ['VAZ 2101', 'common', 64, 'sedan', 5000, 509],
    ['Lada 2110', 'common', 81, 'sedan', 7000, 510], ['Lada 2115', 'common', 81, 'sedan', 7000, 511], ['Lada 4x4 Urban', 'common', 83, 'suv', 11500, 512],
    ['Lada 2107', 'common', 75, 'sedan', 6000, 513], ['Lada 2106', 'common', 75, 'sedan', 6000, 514], ['Lada 2108', 'common', 75, 'hatch', 6000, 515],
    ['Lada 2112', 'common', 90, 'hatch', 7000, 516], ['Moskvich 2141', 'common', 72, 'hatch', 5000, 517], ['VAZ 2109', 'common', 75, 'hatch', 6000, 519],
    ['Moskvich 2140', 'common', 75, 'sedan', 5000, 522], ['GAZ 3102', 'common', 100, 'sedan', 10000, 524], ['UAZ Buhanka', 'common', 112, 'van', 14000, 525],
    ['Lada Samara Cross', 'common', 75, 'hatch', 9000, 526], ['GAZ 24 Volga', 'rare', 95, 'sedan', 30000, 527], ['Moskvich 401', 'rare', 23, 'sedan', 25000, 530],
    ['Moskvich 408', 'rare', 50, 'sedan', 20000, 531], ['VAZ 2103', 'rare', 71, 'sedan', 6000, 532], ['UAZ 469', 'rare', 75, 'suv', 18000, 533],
    ['VAZ 2102', 'rare', 64, 'wagon', 5000, 536], ['GAZ M20 Pobeda', 'rare', 52, 'sedan', 35000, 538], ['GAZ 13 Chaika', 'epic', 195, 'sedan', 150000, 38],
    ['ZIS 101', 'epic', 110, 'sedan', 120000, 39], ['Marussia B1', 'epic', 300, 'super', 130000, 539], ['ZIL 111', 'epic', 200, 'sedan', 250000, 540],
    ['Aurus Senat', 'mythic', 598, 'sedan', 330000, 40], ['Marussia B2', 'mythic', 420, 'super', 180000, 541],
    // добавлены (миграция 56)
    ['GAZ 21 Volga', 'common', 75, 'sedan', 30000, 543],
  ] },
  6: { flag: 'cn', country: 'Китай', base: 600, cars: [
    // id закреплены: перенесённые и убранные машины остаются у владельцев, их id не переиспользуются
    ['BYD Seagull', 'common', 101, 'hatch', 10000, 41], ['BYD Dolphin', 'common', 201, 'hatch', 17000, 42], ['BYD Atto 3', 'common', 201, 'suv', 21000, 43],
    ['BYD Seal', 'common', 308, 'sedan', 26000, 600], ['BYD Han', 'common', 241, 'sedan', 30000, 601], ['BYD Song Plus', 'common', 197, 'suv', 25000, 602],
    ['Chery Tiggo 7 Pro', 'common', 147, 'suv', 18000, 603], ['Chery Tiggo 4', 'common', 147, 'suv', 14000, 604], ['Chery Tiggo 9', 'common', 254, 'suv', 30000, 605],
    ['Haval H6', 'common', 201, 'suv', 19000, 606], ['Changan CS55 Plus', 'common', 188, 'suv', 16000, 607], ['Changan CS75 Plus', 'common', 233, 'suv', 19000, 608],
    ['Changan UNI-K', 'common', 233, 'suv', 25000, 609], ['Changan UNI-V', 'common', 188, 'sedan', 17000, 610], ['Chery Jaecoo J7', 'common', 147, 'suv', 22000, 611],
    ['MG4', 'common', 201, 'hatch', 20000, 612], ['Chery Arrizo 6 Pro', 'common', 197, 'sedan', 12000, 613], ['Wuling Hongguang Mini EV', 'common', 40, 'hatch', 5000, 614],
    ['Hongqi H5', 'common', 169, 'sedan', 22000, 615], ['Hongqi HS5', 'common', 224, 'suv', 27000, 616], ['Neta V', 'common', 94, 'suv', 11000, 617],
    ['GAC Trumpchi GS4', 'common', 151, 'suv', 15000, 618], ['Chery QQ', 'common', 68, 'hatch', 6000, 619], ['Geely Binyue', 'common', 177, 'suv', 13000, 620],
    ['Geely Galaxy', 'common', 218, 'suv', 18000, 621], ['BYD Seal U', 'common', 218, 'suv', 26000, 622], ['Haval H9', 'common', 218, 'suv', 30000, 623],
    ['Chery Tiggo 8 Pro', 'common', 197, 'suv', 24000, 624], ['BYD e6', 'common', 218, 'van', 25000, 625], ['Jetour Dashing', 'common', 197, 'suv', 15000, 626],
    ['Tank 300', 'rare', 227, 'suv', 35000, 44], ['Zeekr 001', 'rare', 536, 'hatch', 42000, 45], ['Xiaomi YU7', 'rare', 690, 'suv', 35000, 627],
    ['Xiaomi SU7', 'rare', 664, 'sedan', 30000, 628], ['Xpeng P7', 'rare', 473, 'sedan', 32000, 629], ['Hongqi H9', 'rare', 360, 'sedan', 50000, 630],
    ['Avatr 11', 'rare', 578, 'suv', 42000, 631], ['Zeekr X', 'rare', 428, 'suv', 28000, 632], ['Zeekr 7X', 'rare', 637, 'suv', 32000, 634],
    ['MG Cyberster', 'rare', 536, 'roadster', 45000, 635], ['Voyah Courage', 'rare', 435, 'suv', 35000, 637], ['Wuling Hongguang S', 'rare', 99, 'van', 8000, 638],
    ['Xiaomi SU7 Ultra', 'epic', 1548, 'sedan', 74000, 46], ['BYD Yangwang U8', 'epic', 1180, 'suv', 150000, 47], ['GAC Aion Hyper SSR', 'epic', 1225, 'super', 175000, 639],
    ['Hongqi S9', 'epic', 1400, 'super', 1400000, 640], ['BYD Yangwang U9', 'mythic', 1287, 'super', 230000, 48], ['NIO EP9', 'mythic', 1341, 'super', 1480000, 641],
    // добавлены (миграция 56)
    ['Li Auto L9', 'common', 449, 'suv', 60000, 648], ['NIO ET7', 'common', 653, 'sedan', 65000, 649], ['Haval Jolion', 'common', 150, 'suv', 20000, 650],
    ['Geely Monjaro', 'common', 238, 'suv', 35000, 651],
  ] },
  7: { flag: 'fr', country: 'Франция', base: 700, cars: [
    // id закреплены: убранные из контейнера машины остаются у владельцев, их id не переиспользуются
    ['Peugeot 208', 'common', 100, 'hatch', 21000, 49], ['Renault Clio', 'common', 90, 'hatch', 20000, 50], ['Peugeot 2008', 'common', 130, 'suv', 26000, 51],
    ['Peugeot 308', 'common', 130, 'hatch', 29000, 700], ['Renault Megane E-Tech', 'common', 220, 'suv', 40000, 701], ['Renault Captur', 'common', 140, 'suv', 24000, 702],
    ['Renault Duster', 'common', 115, 'suv', 18000, 703], ['Renault 5 Alpine', 'common', 93, 'hatch', 15000, 704], ['Renault Austral', 'common', 160, 'suv', 35000, 705],
    ['Dacia Sandero', 'common', 90, 'hatch', 13000, 706], ['Peugeot 508', 'common', 180, 'sedan', 38000, 707], ['Renault Arkana', 'common', 140, 'suv', 29000, 708],
    ['Citroen C3 2015', 'common', 82, 'hatch', 16000, 709], ['Renault Clio Williams', 'common', 150, 'hatch', 25000, 710], ['Renault Kadjar', 'common', 140, 'suv', 27000, 712],
    ['Renault Twingo', 'common', 65, 'hatch', 14000, 713], ['Renault Zoe', 'common', 136, 'hatch', 32000, 714], ['Renault Koleos', 'common', 170, 'suv', 35000, 715],
    ['Peugeot 206', 'common', 90, 'hatch', 14000, 716], ['Peugeot 207', 'common', 95, 'hatch', 16000, 717], ['Peugeot 406', 'common', 135, 'sedan', 22000, 718],
    ['Peugeot 407', 'common', 140, 'sedan', 24000, 719], ['Dacia Logan', 'common', 90, 'sedan', 11000, 720], ['Renault Megane', 'common', 140, 'hatch', 24000, 721],
    ['Renault Laguna', 'common', 150, 'sedan', 26000, 722], ['Peugeot 307', 'common', 110, 'hatch', 18000, 723], ['Peugeot 107', 'common', 68, 'hatch', 11000, 724],
    ['Citroen C3 Picasso', 'common', 95, 'van', 18000, 725], ['Renault Clio 2', 'common', 75, 'hatch', 12000, 726], ['Renault Espace', 'rare', 200, 'suv', 45000, 52],
    ['Alpine A110', 'rare', 252, 'coupe', 70000, 53], ['Citroen C5 Aircross', 'rare', 130, 'suv', 32000, 727], ['Renault Clio RS', 'rare', 220, 'hatch', 30000, 728],
    ['Peugeot RCZ', 'rare', 270, 'coupe', 38000, 729], ['Alpine A110 S', 'rare', 300, 'coupe', 82000, 730], ['Renault Megane RS', 'rare', 300, 'hatch', 45000, 731],
    ['Renault Kangoo', 'rare', 110, 'van', 21000, 732], ['Peugeot 106 Rallye', 'rare', 100, 'hatch', 20000, 733], ['Renault Clio V6', 'rare', 255, 'hatch', 60000, 734],
    ['Citroen SM', 'rare', 170, 'coupe', 70000, 736], ['Peugeot e-208', 'rare', 136, 'hatch', 34000, 737], ['Peugeot 205 GTI', 'rare', 130, 'hatch', 30000, 738],
    ['Bugatti Chiron Pur Sport', 'epic', 1500, 'super', 3600000, 54], ['Bugatti Veyron', 'epic', 1001, 'super', 1700000, 55], ['Bugatti Divo', 'epic', 1500, 'super', 5800000, 739],
    ['Bugatti EB110', 'epic', 553, 'super', 2000000, 740], ['Bugatti Chiron', 'mythic', 1500, 'super', 3000000, 56], ['Bugatti Tourbillon', 'mythic', 1800, 'super', 4000000, 741],
    // добавлены (миграция 56)
    ['Citroen 2CV', 'common', 29, 'hatch', 12000, 748], ['Citroen DS 19', 'rare', 75, 'sedan', 80000, 749], ['Peugeot 3008', 'common', 130, 'suv', 35000, 750],
    ['Renault 4', 'common', 34, 'hatch', 10000, 751],
  ] },
  8: { flag: 'world', country: 'Другие страны', base: 800, cars: [
    // id закреплены: перенесённые и убранные машины остаются у владельцев, их id не переиспользуются
    ['Kia Sportage', 'common', 187, 'suv', 27990, 57], ['Hyundai Tucson', 'common', 187, 'suv', 28705, 58], ['Kia Rio', 'common', 120, 'sedan', 17000, 59],
    ['Hyundai Elantra', 'common', 147, 'sedan', 21625, 800], ['Kia K5', 'common', 191, 'sedan', 26690, 801], ['Hyundai Sonata', 'common', 191, 'sedan', 26900, 802],
    ['Kia Sorento', 'common', 191, 'suv', 31990, 803], ['Hyundai Santa Fe', 'common', 277, 'suv', 33950, 804], ['Kia Picanto', 'common', 84, 'hatch', 14000, 805],
    ['Hyundai Creta', 'common', 123, 'suv', 18000, 806], ['Hyundai Ioniq 5', 'common', 225, 'suv', 42500, 807], ['Kia EV6', 'common', 225, 'suv', 42600, 808],
    ['Skoda Octavia', 'common', 150, 'sedan', 27000, 809], ['Skoda Kodiaq', 'common', 190, 'suv', 38000, 810], ['Skoda Superb', 'common', 190, 'sedan', 36000, 811],
    ['Skoda Kamiq', 'common', 150, 'suv', 25000, 812], ['Skoda Karoq', 'common', 150, 'suv', 29000, 813], ['Volvo XC60', 'common', 247, 'suv', 44450, 814],
    ['Volvo XC90', 'common', 247, 'suv', 57000, 815], ['Kia Telluride', 'common', 291, 'suv', 36190, 818], ['Polestar 1', 'rare', 609, 'coupe', 155000, 819],
    ['Kia Carnival', 'common', 287, 'van', 36700, 820], ['Hyundai Kona', 'common', 147, 'suv', 24550, 821], ['Polestar 2', 'common', 299, 'sedan', 49900, 824],
    ['Kia Seltos', 'common', 147, 'suv', 24690, 825], ['Hyundai i20', 'common', 100, 'hatch', 20000, 826], ['Kia Stinger', 'rare', 368, 'sedan', 51000, 828],
    ['Hyundai Ioniq 5 N', 'rare', 641, 'suv', 66100, 829], ['Kia EV9', 'rare', 379, 'suv', 54900, 830], ['Genesis GV80', 'rare', 375, 'suv', 58000, 831],
    ['Genesis G90', 'rare', 409, 'sedan', 90000, 832], ['Hyundai i30 N', 'rare', 280, 'hatch', 36000, 838], ['Koenigsegg Jesko', 'mythic', 1600, 'super', 3000000, 64],
    // добавлены (миграция 56)
    ['Koenigsegg Agera RS', 'mythic', 1360, 'super', 2500000, 842], ['Hyundai Veloster N', 'common', 275, 'hatch', 33000, 843], ['Volvo XC40 Recharge', 'common', 408, 'suv', 55000, 844],
    ['Skoda Fabia', 'common', 95, 'hatch', 20000, 845],
  ] },
  9: { flag: 'uk', country: 'Великобритания', base: 900, cars: [
    // id закреплены: перенесённые и убранные машины остаются у владельцев, их id не переиспользуются
    ['Mini Cooper', 'common', 134, 'hatch', 28750, 816], ['Mini Countryman', 'common', 241, 'suv', 39000, 817], ['Mini John Cooper Works', 'rare', 228, 'hatch', 36000, 836],
    ['Range Rover Evoque', 'common', 246, 'suv', 50350, 822], ['Land Rover Discovery', 'common', 355, 'suv', 60000, 823], ['Land Rover Defender', 'rare', 395, 'suv', 57000, 60],
    ['Range Rover', 'rare', 395, 'suv', 107000, 61], ['Range Rover Sport', 'rare', 395, 'suv', 84000, 827], ['Jaguar F-Type', 'rare', 575, 'coupe', 79000, 833],
    ['Aston Martin Vantage', 'rare', 656, 'coupe', 191000, 834], ['Aston Martin DBS', 'epic', 715, 'coupe', 330000, 839], ['Bentley Continental GT', 'rare', 650, 'coupe', 240000, 835],
    ['Lotus Emira', 'rare', 400, 'coupe', 99900, 837], ['Rolls-Royce Ghost', 'epic', 563, 'sedan', 340000, 62], ['Rolls-Royce Cullinan', 'epic', 563, 'suv', 400000, 63],
    ['McLaren 720S', 'epic', 710, 'super', 310000, 840], ['McLaren P1', 'mythic', 903, 'super', 1150000, 841], ['Lotus Eletre', 'rare', 603, 'suv', 110000, 633],
    ['Lotus Emeya', 'rare', 905, 'sedan', 105000, 636],
    // добавлены: в каждом контейнере не меньше 30 машин
    ['Aston Martin DB11', 'epic', 630, 'coupe', 205000, 901], ['Aston Martin DBX', 'rare', 542, 'suv', 190000, 902], ['Rolls-Royce Wraith', 'epic', 624, 'coupe', 340000, 903],
    ['Rolls-Royce Spectre', 'epic', 577, 'coupe', 420000, 904], ['McLaren Artura', 'epic', 671, 'super', 238000, 905], ['McLaren Senna', 'mythic', 789, 'super', 1000000, 906],
    ['Range Rover Velar', 'common', 247, 'suv', 62000, 907], ['MG HS', 'common', 162, 'suv', 28000, 908], ['McLaren GT', 'epic', 612, 'super', 203000, 909],
    ['Aston Martin Valkyrie', 'mythic', 1160, 'super', 3500000, 910], ['Jaguar XJ', 'common', 290, 'sedan', 70000, 911], ['MG 5', 'common', 115, 'sedan', 17000, 912],
    ['Lotus Evora', 'rare', 410, 'coupe', 100000, 913],
    // добавлены (миграция 56)
    ['Jaguar E-Type', 'rare', 265, 'coupe', 200000, 914], ['Lotus Elise', 'common', 217, 'roadster', 60000, 915], ['Austin Mini Cooper', 'common', 76, 'hatch', 30000, 916],
    ['Aston Martin DB5', 'mythic', 282, 'coupe', 1000000, 917],
  ] },
};

const COLORS = ['#c4161c', '#1f4fa8', '#e8e8e8', '#202428', '#8c96a3', '#2e7d4f', '#e8742c', '#f2c230', '#5b2a86', '#2a8f9a', '#7a1218', '#c9ccd1'];
const round = (x) => Math.max(100, Math.round(x / 100) * 100);

// Редкость — по эксклюзивности модели, а не по цене (цены заводские и не трогаются):
// мистическая — единичные гиперкары (десятки штук), легендарная — коллекционные малые серии
// и гиперкары, эпическая — серийные суперкары и топ-версии, редкая — спорт/премиум, обычная — массовые.
// Машины без записи в EXCLUSIVE берут редкость из своей строки (легендарная без записи — не выше эпической).
// FORCE — машины с закреплённой редкостью по id (BMW M5 — бывший подарок VIP; с миграции 52 за VIP дарится
// эксклюзивная BMV M5 F90 Competition, id 990, её нет в контейнерах).
const FORCE = { 14: 'epic' };
export const EXCLUSIVE = {
  // мистическая
  'Hennessey Venom F5': ['mystic', '24 купе'], 'NIO EP9': ['mystic', '16 шт.'], 'Bugatti Divo': ['mystic', '40 шт.'],
  'Mercedes-AMG One': ['mystic', '275 шт., мотор Формулы-1'], 'Aston Martin Valkyrie': ['mystic', '150 купе'], 'Pagani Huayra': ['mystic', '≈100 купе'],
  // легендарная
  'Ferrari LaFerrari': ['mythic', '499 шт.'], 'Porsche 918 Spyder': ['mythic', '918 шт.'], 'Lexus LFA': ['mythic', '500 шт.'],
  'SSC Tuatara': ['mythic', '≈100 шт.'], 'Saleen S7': ['mythic', '≈100 шт.'], 'Ford GT': ['mythic', '≈1350 шт.'],
  'Koenigsegg Jesko': ['mythic', '125 шт.'], 'McLaren P1': ['mythic', '375 шт.'], 'McLaren Senna': ['mythic', '500 шт.'], 'Bugatti Chiron': ['mythic', '500 шт.'],
  'Bugatti Chiron Pur Sport': ['mythic', '60 шт.'], 'Bugatti Tourbillon': ['mythic', '250 шт.'], 'Bugatti Veyron': ['mythic', '450 шт.'],
  'Bugatti EB110': ['mythic', '139 шт.'], 'Alfa Romeo 8C Competizione': ['mythic', '500 шт.'], 'Lamborghini Aventador SVJ': ['mythic', '900 купе'],
  'ZIL 111': ['mythic', '112 шт.'], 'Marussia B2': ['mythic', 'единицы'], 'Aurus Senat': ['mythic', 'малая серия, ручная сборка'],
  'Hongqi S9': ['mythic', 'малая серия'],
  // эпическая
  'BYD Yangwang U9': ['epic'], 'Nissan GT-R Nismo': ['epic'], 'Ferrari SF90 Stradale': ['epic'], 'Lamborghini Revuelto': ['epic'],
  'Ferrari 812 Superfast': ['epic'], 'Ferrari 488 GTB': ['epic'], 'Ferrari F8 Tributo': ['epic'], 'Ferrari 296 GTB': ['epic'],
  'Ferrari Purosangue': ['epic'], 'Lamborghini Huracan': ['epic'], 'Maserati MC20': ['epic'], 'Lancia Delta Integrale': ['epic', 'омологационная легенда ралли'],
  'Ferrari 458 Italia': ['epic'], 'Honda NSX': ['epic'], 'Nissan GT-R': ['epic'], 'Porsche 911 Turbo S': ['epic'], 'Audi R8': ['epic'],
  'Mercedes-Maybach S-Class': ['epic'], 'BMW M5': ['epic'], 'Chevrolet Corvette Z06': ['epic'], 'Chevrolet Corvette ZR1': ['epic'],
  'Dodge Viper': ['epic'], 'Rolls-Royce Ghost': ['epic'], 'Rolls-Royce Cullinan': ['epic'], 'Aston Martin DBS': ['epic'], 'McLaren 720S': ['epic'],
  'Xiaomi SU7 Ultra': ['epic'], 'GAC Aion Hyper SSR': ['epic'], 'GAZ 13 Chaika': ['epic', '3179 шт.'], 'Marussia B1': ['epic', 'малая серия'],
  'ZIS 101': ['epic', 'довоенный лимузин'], 'Renault Clio V6': ['epic', '≈3000 шт.'],
  // редкая
  'Toyota Century': ['rare'], 'Lamborghini Urus': ['rare'], 'Lamborghini Gallardo': ['rare'], 'Ferrari Roma': ['rare'], 'Ferrari Portofino': ['rare'],
  'Lexus LC 500': ['rare'], 'BYD Yangwang U8': ['rare'],
  // обычная (массовые модели)
  'Renault Kangoo': ['common'], 'Renault Talisman': ['common'], 'Wuling Hongguang S': ['common'], 'Peugeot e-208': ['common'], 'Citroen C5 Aircross': ['common'],
};
// ---------- сила, цена и редкость (общие для всех стран) ----------
// Сила — из заводских характеристик: мощность 50 %, разгон 0–100 30 %, макс. скорость 20 % (по логарифмам).
// Цены всех машин каталога переставляются по силе: самая сильная получает самую высокую из имеющихся цен,
// поэтому сильная машина никогда не дешевле слабой, а общий уровень цен не меняется.
// Редкость — по месту в общем списке: 5 мистических, 15 легендарных, 40 эпических, 100 редких, остальные обычные.
import { SPECS } from './car_specs.js';
import { CAR_PRICES } from './car_prices.js';
import { priceBand } from './odds.js';
// CONTAINER_MAX — верх вилки цены контейнера (с миграции 64 — $19 900)
export const PRICE_SCALE = 0.36, CONTAINER_MAX = 19_900;
// цена машины по редкости: обычная до $25 000, редкая до $75 000, эпическая до $200 000,
// легендарная до $600 000, мистическая — от $800 000 (цен между $600 000 и $800 000 нет); заводская цена мистической — от $1 000 000, с наценкой MYSTIC_BOOST
export const RARITY_PRICE = { common: [3_000, 25_000], rare: [25_100, 75_000], epic: [75_100, 200_000], mythic: [201_000, 600_000], mystic: [800_000, 3_300_000] };
// мистические (с миграции 61) — на 10% дороже заводской шкалы: верхушка коллекции, ради которой открывают контейнеры
export const MYSTIC_BOOST = 1.1; // для машин без цены в car_prices.js
// оценка, если завод не публикует: по мощности
const estAccel = (hp) => Math.max(2.0, Math.min(30, +(14 - Math.log2(hp / 60) * 2.9).toFixed(1)));
const estSpeed = (hp) => Math.round(Math.min(420, 110 + Math.sqrt(hp) * 8));
export function specsOf(model, hp0) {
  const s = SPECS[model];
  const hp = s?.[0] ?? hp0;
  return { hp, speed: s?.[1] ?? estSpeed(hp), accel: s?.[2] ?? estAccel(hp), factory: (s?.[1] != null ? 1 : 0) | (s?.[2] != null ? 2 : 0) };
}
export const strength = ({ hp, speed, accel }) => 0.5 * Math.log(hp) + 0.3 * Math.log(10 / accel) + 0.2 * Math.log(speed);
let TABLE = null;
export function globalTable() {
  if (TABLE) return TABLE;
  const all = [];
  for (const cid of Object.keys(WORLD).map(Number)) {
    let next = WORLD[cid].base;
    WORLD[cid].cars.forEach((c, i) => all.push({ cid, i, id: c[5] ?? next++, msrp: c[4], sp: specsOf(c[0], c[2]) }));
  }
  for (const x of all) x.st = strength(x.sp);
  // Car Auction 2.0 — единая шкала: игровая цена = заводская цена (MSRP, USD) × PRICE_SCALE.
  // Поэтому машина дороже в реальности всегда дороже и в игре (раньше редкость считалась внутри
  // контейнера и, например, Nissan GT-R стоил больше Bugatti Veyron). Редкость — по игровой цене:
  // обычная до $25 000, редкая до $75 000, эпическая до $200 000, легендарная до $600 000, мистическая — от $1 000 000.
  // Цен между $600 000 и $1 000 000 нет: этот отрезок сжимается в $520 000–$600 000 с сохранением порядка.
  for (const x of all) {
    let p = x.msrp * PRICE_SCALE;
    if (p > 600_000 && p < 1_000_000) p = 520_000 + (p - 600_000) * 0.2;
    p = Math.max(3_000, p);
    if (p >= 1_000_000) p *= MYSTIC_BOOST;
    x.price = Math.round(p / (p >= 200_000 ? 1000 : 100)) * (p >= 200_000 ? 1000 : 100);
    // с миграции 62 — цены из баланса (car_prices.js): заводская цена + сила внутри редкости; редкость та же
    if (CAR_PRICES[x.id]) x.price = CAR_PRICES[x.id];
    x.rarity = x.price <= 25_000 ? 'common' : x.price <= 75_000 ? 'rare' : x.price <= 200_000 ? 'epic' : x.price <= 600_000 ? 'mythic' : 'mystic';
  }
  TABLE = {};
  for (const x of all) (TABLE[x.cid] ??= [])[x.i] = x;
  return TABLE;
}
export function rarities(cid) { return globalTable()[cid].map((x) => x.rarity); }
export function buildCountry(cid) {
  const W = WORLD[cid], T = globalTable()[cid];
  return W.cars.map(([model, , , body, , keep], i) => {
    const { rarity, price, sp } = T[i];
    const sport = { common: 0, rare: 1, epic: 2, mythic: 3, mystic: 4 }[rarity];
    const handling = Math.min(98, 52 + sport * 10 + (body === 'super' || body === 'coupe' ? 8 : body === 'suv' || body === 'van' ? -6 : 0) + (i % 5));
    const reliability = Math.max(55, Math.min(95, 88 - sport * 3 - (cid == 5 ? 12 : cid == 4 ? 6 : 0) + (i % 4)));
    return [gameName(model), model, rarity, sp.speed, sp.accel, sp.hp, handling, reliability, round(price), body, COLORS[i % COLORS.length], keep, sp.factory];
  });
}

// Состав контейнеров: контейнер 8 «Неизвестный» — свои машины и все российские; российский контейнер (5)
// убран с аукциона (уже полученные игроками российские контейнеры открываются как раньше).
export const CONTAINER_EXTRA = { 8: [5] };
// своя шкала редкости не действует в «Неизвестном» (8) и в выключенной России (5): там общая шкала по всей игре
export const OWN_SCALE_EXCLUDED = [5, 8];
export const DISABLED_CONTAINERS = [5];
export const RENAMED_CONTAINERS = { 8: { name: 'Контейнер «Неизвестный»', country: 'Неизвестный', emoji: '❓' } };
// новые контейнеры: создаются миграцией
export const NEW_CONTAINERS = { 9: { name: 'Британский контейнер', country: 'Великобритания', emoji: '🇬🇧', flag: 'uk' } };

// Цена контейнера = средняя цена машины внутри с учётом шансов редкостей (кратно $500), не больше $19 900 (миграция 64).
// Быстрая продажа возвращает 90 % цены машины, поэтому в среднем контейнер чуть в минус,
// а редкие машины дают выигрыш. (Раньше старт был ≈55 % от средней машины — контейнеры «печатали» деньги.)
export const CHANCES = { common: 740, rare: 215, epic: 40, mythic: 4, mystic: 1 };
// Вилка цены контейнера и стартовая цена (середина вилки): см. odds.js — цена и шансы связаны,
// в любой точке вилки контейнер стоит примерно столько, сколько в среднем стоит машина из него.
export function containerCars(cid) {
  return [cid, ...(CONTAINER_EXTRA[cid] ?? [])].flatMap((c) => globalTable()[c].map((x) => ({ rarity: x.rarity, price: Math.max(100, Math.round(x.price / 100) * 100) })));
}
// с миграции 62 — вилки и стартовые цены контейнеров из баланса (Cargoo_balance_proposal_v1): цена ≈ ожидаемая стоимость
// машины из контейнера, tTop — насколько растут шансы редких машин к верху вилки (1 — как рассчитано, меньше — слабее)
export const CONTAINER_BALANCE = {
  1: { lo: 18_400, hi: 24_000, tTop: 1, price: 21_500 }, 2: { lo: 20_500, hi: 24_000, tTop: 0.389, price: 23_500 },
  3: { lo: 21_500, hi: 24_000, tTop: 1, price: 21_500 }, 4: { lo: 17_500, hi: 23_500, tTop: 1, price: 20_500 },
  6: { lo: 16_500, hi: 22_500, tTop: 0.494, price: 19_500 }, 7: { lo: 13_000, hi: 18_000, tTop: 1, price: 16_000 },
  8: { lo: 16_000, hi: 22_000, tTop: 0.758, price: 19_000 }, 9: { lo: 21_000, hi: 24_000, tTop: 0.415, price: 24_000 },
};
// 64: контейнер не дороже $19 900 — вилка и цена сжимаются пропорционально (место цены в вилке и шансы те же)
const fit = (b) => { const k = Math.min(1, CONTAINER_MAX / b.hi); const r = (x) => Math.round((x * k) / 100) * 100;
  return { lo: r(b.lo), hi: Math.min(CONTAINER_MAX, r(b.hi)), tTop: b.tTop, price: Math.min(CONTAINER_MAX, r(b.price)) }; };
export function containerBand(cid) {
  const b = CONTAINER_BALANCE[cid];
  return b ? (({ lo, hi, tTop }) => ({ lo, hi, tTop }))(fit(b)) : priceBand(containerCars(cid), CONTAINER_MAX);
}
export function containerPrice(cid) {
  if (CONTAINER_BALANCE[cid]) return fit(CONTAINER_BALANCE[cid]).price;
  const { lo, hi } = containerBand(cid);
  return Math.round((lo + hi) / 2 / 500) * 500;
}
