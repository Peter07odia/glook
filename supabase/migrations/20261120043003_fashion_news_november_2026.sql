-- Editorial source links can carry optional publisher-supplied photography and attribution.
-- Existing clients continue to read each source's label and URL.
update public.fashion_articles article
set sources = updates.sources
from (values
  (
    'cecilie-bahnsen-fleece',
    '[{"label":"View the Canadian collection","publisher":"UNIQLO Canada","url":"https://www.uniqlo.com/ca/en/women/special-collaboration/uniqlo-and-cecilie-bahnsen","image":{"url":"https://www.uniqlo.com/jp/ja/contents/corp/press-release/f42c2df0808265ba0067e344c0f311d5f2bd9a7b.png","alt":"Cecilie Bahnsen’s fleece collection shown on four people beside the water","credit":"UNIQLO"}},{"label":"Find participating stores","publisher":"UNIQLO Canada","url":"https://www.uniqlo.com/ca/en/special-feature/collaboration/uniqlo-and-cecilie-bahnsen/26fw/store"},{"label":"Read the designer announcement","publisher":"UNIQLO Japan","url":"https://www.uniqlo.com/jp/ja/contents/corp/press-release/2026/11/uniqlo_and_cecilie_bahnsen_202.html"}]'::jsonb
  ), (
    'trench-after-dark',
    '[{"label":"See the Winter 2026 campaign","publisher":"Burberry","url":"https://www.burberryplc.com/news/brand/2026/burberry-unveils-winter-2026-campaign-starring-fka-twigs-and-romeo-beckham","image":{"url":"https://www.burberryplc.com/content/dam/burberryplc/corporate/images/newsroom/brand/2026/winter-2026/winter-2026-7.jpg/_jcr_content/renditions/cq5dam.thumbnail.640.640.png","alt":"FKA twigs in a belted dark coat by the Thames at night","credit":"Glen Luchford / Burberry"}}]'::jsonb
  ), (
    'two-washes-of-denim',
    '[{"label":"Read the double-denim styling guide","publisher":"Levi’s","url":"https://www.levi.com/LV/en/blog/article/how-to-style-double-denim","image":{"url":"https://lscoglobal.scene7.com/is/image/lscoglobal/H126_EU_LEVIS_BLOG_DOUBLE_DENIM_HEADER_D?fmt=jpeg&qlt=70&resMode=sharp2&fit=crop,1&op_usm=0.6,0.6,8&wid=1200&hei=630","alt":"Levi’s double-denim styling editorial","credit":"Levi’s"}}]'::jsonb
  )
) as updates(slug, sources)
where article.slug = updates.slug;

insert into public.fashion_articles (slug, topic_slug, title, summary, body, sources, styling_note, published_at) values
  (
    'hm-studio-holiday-2026', 'seasonal-trends', 'H&M Studio brings the opera to party season',
    'The November 19 drop takes its cues from Parisian opera houses, with satin tuxedo details and dresses built for movement.',
    array[
      'H&M Studio’s Holiday 2026 collection arrived November 19. Early twentieth-century Paris is the reference, but the pieces read as contemporary eveningwear. A stand-collar tuxedo jacket turns to reveal a satin back, and a dark wool coat is cut to flare away from the body.',
      'The collection makes a case for letting one dramatic piece carry an outfit. A plain dress leaves room for a statement coat. A sharp jacket can do the same job over trousers you already own.'
    ],
    '[{"label":"Read the collection announcement","publisher":"H&M Press","url":"https://press.hm.com/newsroom/2026/hm-studio-turns-up-the-drama-for-its-holiday-2026-collection","image":{"url":"https://prcdn.freetls.fastly.net/release_image/11958/950/11958-950-bc8b961ea92617100fa84e3b3b40496c-1620x1080.jpg?width=1200&fit=bounds&quality=82&format=jpeg","alt":"H&M Studio model in a black evening dress and hat on an ornate sofa","credit":"H&M Studio"}},{"label":"See the campaign photography","publisher":"H&M via PR TIMES","url":"https://prtimes.jp/main/html/rd/p/000000950.000011958.html"},{"label":"Read Vogue’s collection review","publisher":"Vogue","url":"https://www.vogue.com/article/hm-studio-winter-collection-2026"}]',
    'an evening outfit with a tailored jacket or a dramatic coat, simple dark layers and one satin or polished detail',
    now()
  ), (
    'bad-bunny-adidas-badbo-november-2026', 'street-style', 'Bad Bunny’s BadBo gets two new colourways',
    'A grey suede-and-leather pair and a brown-and-pink low-top landed November 12.',
    array[
      'The latest adidas Originals and Bad Bunny release pairs a grey BadBo 1.0 with a lower-profile 1.1 in brown, grey and pale pink. adidas connects the first palette to rain in Puerto Rico and the second to the coastline at sunset.',
      'The campaign features skateboarder Tyshawn Jones and Olympic shooter Kim Ye-ji among its cast. The new colourways launched through adidas CONFIRMED and select retailers on November 12.'
    ],
    '[{"label":"Read the BadBo release announcement","publisher":"adidas News","url":"https://news.adidas.com/bad-bunny/adidas-originals-and-bad-bunny-bring-a-new-perspective-to-the-badbo-franchise--celebrating-individua/s/816e698a-6576-4f92-bc8f-5343184300b8","image":{"url":"https://preview.thenewsmarket.com/Previews/ADID/StillAssets/1920x1080/737361_v3.jpg","alt":"Kim Ye-ji in black adidas trackwear and BadBo sneakers","credit":"adidas Originals"}}]',
    'low-profile sneakers with straight-leg pants and a tonal track jacket or lightweight bomber',
    now() - interval '1 second'
  )
on conflict (slug) do nothing;
