/**
 * Reviewed display names and parent relationships. Coordinates are representative
 * points and remain null unless their source gives a point for the same entity.
 */
export const curatedCities = [
  {id: 1001, governorateId: 3, slug: 'alexandria-city', nameAr: 'الإسكندرية', nameEn: 'Alexandria',
    source: 'https://www.experienceegypt.eg/files/Alexandria-Eng.pdf'},
  {id: 1002, governorateId: 23, slug: 'sidi-abdel-rahman', nameAr: 'سيدي عبد الرحمن', nameEn: 'Sidi Abdel Rahman',
    source: 'https://marassi.eg/'},
];

export const curatedDistricts = [
  {id: 1001, cityId: 17, slug: 'fifth-settlement', nameAr: 'التجمع الخامس', nameEn: 'Fifth Settlement',
    latitude: 30.00472, longitude: 31.43417, source: 'https://en.wikipedia.org/wiki/Fifth_Settlement',
    extraAliases: ['5th Settlement', 'التجمع']},
  {id: 1002, cityId: 1001, slug: 'smouha', nameAr: 'سموحة', nameEn: 'Smouha',
    source: 'https://www.experienceegypt.eg/files/Alexandria-Eng.pdf'},
  {id: 1003, cityId: 1001, slug: 'san-stefano', nameAr: 'سان ستيفانو', nameEn: 'San Stefano',
    source: 'https://www.experienceegypt.eg/files/Alexandria-Eng.pdf'},
  {id: 1004, cityId: 1001, slug: 'gleem', nameAr: 'جليم', nameEn: 'Gleem',
    source: 'https://www.experienceegypt.eg/files/Alexandria-Eng.pdf'},
];

export const curatedCompounds = [
  {id: 1001, cityId: 17, slug: 'cairo-festival-city', nameAr: 'كايرو فستيفال سيتي', nameEn: 'Cairo Festival City',
    developer: 'Al-Futtaim', source: 'https://www.cairofestivalcity.com/about-us/'},
  {id: 1002, cityId: 59, slug: 'icity-october', nameAr: 'آي سيتي أكتوبر', nameEn: 'iCity October',
    developer: 'Mountain View', source: 'https://www.mountainviewegypt.com/projects/icity-october'},
  {id: 1003, cityId: 60, slug: 'beverly-hills', nameAr: 'بيفرلي هيلز', nameEn: 'Beverly Hills',
    developer: 'SODIC', source: 'https://cms.sodic.com/uploads/Separate_financial_statements_as_of_30_09_2014_123466323b.pdf#page=33'},
  {id: 1004, cityId: 1001, districtId: 1003, slug: 'san-stefano-grand-plaza', nameAr: 'سان ستيفانو جراند بلازا',
    nameEn: 'San Stefano Grand Plaza', source: 'https://itda.gov.eg/TMD/943/newapp%204.pdf#page=128'},
  {id: 1005, cityId: 1002, slug: 'marassi', nameAr: 'مراسي', nameEn: 'Marassi',
    developer: 'Emaar Misr', source: 'https://www.emaarmisr.com/our-communities/marassi-north-coast/'},
  {id: 1006, cityId: 252, slug: 'porto-sokhna', nameAr: 'بورتو السخنة', nameEn: 'Porto Sokhna',
    developer: 'Amer Group', source: 'https://amer-group.com/index.php/our-projects/porto-sokhna/'},
  {id: 1007, cityId: 156, slug: 'sahl-hasheesh', nameAr: 'سهل حشيش', nameEn: 'Sahl Hasheesh',
    developer: 'Egyptian Resorts Company', source: 'https://www.erc-egypt.com/pdf/bc23d739543f95042f97d79991bd8311.pdf#page=2'},
];
