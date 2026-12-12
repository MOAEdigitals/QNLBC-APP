/**
 * Ministry Helps: the kind of pages found at the back of a pastor's Bible (ceremony guides,
 * verses for occasions, short ministry guides). All wording here is our own (Marius, Dec 12),
 * not copied from any published pastor's Bible. Every text has English and Tagalog.
 */
export type HelpsLanguage = 'en' | 'tl';
export type Bilingual = { en: string; tl: string };

export interface HelpStep {
  title: Bilingual;
  body?: Bilingual;
  /** Words to read aloud, shown in a quote box. */
  say?: Bilingual;
  /** Bible references, e.g. "Mark 10:13-16"; each opens in the Bible. */
  refs?: string[];
}

export interface HelpPage {
  id: string;
  group: 'ceremony' | 'guide';
  title: Bilingual;
  meta: Bilingual;
  steps: HelpStep[];
}

export interface Occasion {
  id: string;
  title: Bilingual;
  refs: string[];
}

const t = (en: string, tl: string): Bilingual => ({ en, tl });

export const ceremonies: HelpPage[] = [
  {
    id: 'wedding', group: 'ceremony', title: t('Wedding', 'Kasal'), meta: t('About 30 to 45 minutes', 'Mga 30 hanggang 45 minuto'),
    steps: [
      { title: t('Processional', 'Prusisyon'), body: t('The groom and the pastor wait at the front. The entourage enters, then the bride with her parents.', 'Naghihintay sa harap ang lalaking ikakasal at ang pastor. Papasok ang entourage, saka ang babaeng ikakasal kasama ang kanyang mga magulang.') },
      { title: t('Welcome and opening prayer', 'Pagbati at panalangin'), say: t('We are gathered here before God and these witnesses to join this man and this woman in holy marriage, which God himself made and blessed.', 'Nagtitipon tayo ngayon sa harapan ng Diyos at ng mga saksing ito upang pag-isahin ang lalaki at babaeng ito sa banal na pag-aasawa, na ang Diyos mismo ang nagtatag at nagpala.') },
      { title: t('Giving of the bride', 'Paghahatid sa babaeng ikakasal'), say: t('Who gives this woman to be married to this man?', 'Sino ang naghahatid sa babaeng ito upang ikasal sa lalaking ito?'), body: t('The parents answer: "We do." The groom receives the bride.', 'Sasagot ang mga magulang: "Kami po." Tatanggapin ng lalaki ang babae.') },
      { title: t('Scripture reading', 'Pagbasa ng Salita'), refs: ['Genesis 2:18-24', 'Ephesians 5:22-33', '1 Corinthians 13:4-8', 'Ecclesiastes 4:9-12'] },
      { title: t('Message', 'Mensahe'), body: t('A short message on marriage as a covenant before God: love, faithfulness, and Christ at the center of the home.', 'Maikling mensahe tungkol sa pag-aasawa bilang tipan sa harap ng Diyos: pag-ibig, katapatan, at si Cristo bilang sentro ng tahanan.') },
      { title: t('Vows', 'Mga pangako'), say: t('I take you to be my wife (husband), to have and to hold from this day forward, for better or for worse, for richer or for poorer, in sickness and in health, to love and to cherish, until death parts us. This is my promise before God.', 'Tinatanggap kita bilang aking asawa, mula sa araw na ito, sa hirap at ginhawa, sa yaman at kahirapan, sa sakit at kalusugan, upang mahalin at pakaingatan, hanggang kamatayan ang maghiwalay sa atin. Ito ang aking pangako sa harap ng Diyos.'), body: t('Each says the vow in turn, repeating after the pastor.', 'Isa-isa nilang sasabihin ang pangako, inuulit ang sinasabi ng pastor.') },
      { title: t('Rings', 'Mga singsing'), say: t('With this ring I marry you, as a sign of my love and faithfulness, in the name of the Father, and of the Son, and of the Holy Spirit.', 'Sa singsing na ito, ikaw ay aking pinakakasalan, bilang tanda ng aking pag-ibig at katapatan, sa pangalan ng Ama, ng Anak, at ng Espiritu Santo.') },
      { title: t('Cord, veil and coins (optional)', 'Kordon, belo at arras (kung mayroon)'), body: t('Sponsors place the veil and the cord on the couple. The groom gives the coins as a promise to provide for the home.', 'Ilalagay ng mga sponsor ang belo at kordon sa magkasintahan. Iaabot ng lalaki ang arras bilang pangakong itataguyod ang tahanan.') },
      { title: t('Prayer of blessing', 'Panalangin ng pagbabasbas'), body: t('The couple kneels. The pastor prays for their home, their love, and their children to come.', 'Luluhod ang mag-asawa. Ipapanalangin ng pastor ang kanilang tahanan, pag-ibig, at magiging mga anak.'), refs: ['Numbers 6:24-26'] },
      { title: t('Pronouncement', 'Pagpapahayag'), say: t('By the authority given to me as a minister of the Gospel and by the laws of the Republic of the Philippines, I now pronounce you husband and wife. What God has joined together, let no one separate.', 'Sa kapangyarihang ibinigay sa akin bilang ministro ng Ebanghelyo at ng mga batas ng Republika ng Pilipinas, kayo ay idinedeklara kong mag-asawa na. Ang pinagsama ng Diyos ay huwag paghiwalayin ng tao.'), refs: ['Mark 10:9'] },
      { title: t('Signing and presentation', 'Pagpirma at pagpapakilala'), body: t('The couple, sponsors and officiating minister sign the marriage certificate (four copies). Then the pastor presents the new couple to the church.', 'Pipirma ang mag-asawa, mga sponsor at ang nagkasal sa marriage certificate (apat na kopya). Saka ipapakilala ng pastor ang bagong mag-asawa sa kapulungan.') },
    ],
  },
  {
    id: 'baptism', group: 'ceremony', title: t('Baptism', 'Bautismo'), meta: t('Before the service or after the message', 'Bago ang pagsamba o pagkatapos ng mensahe'),
    steps: [
      { title: t('Before the day', 'Bago ang araw'), body: t('Meet each candidate: make sure they understand the Gospel and have trusted Christ. Prepare a change of clothes and towels.', 'Kausapin ang bawat kandidato: tiyaking nauunawaan nila ang Ebanghelyo at nanampalataya kay Cristo. Maghanda ng pamalit na damit at tuwalya.') },
      { title: t('Scripture reading', 'Pagbasa ng Salita'), refs: ['Matthew 28:18-20', 'Romans 6:3-4', 'Acts 2:38-41'] },
      { title: t('Meaning of baptism', 'Kahulugan ng bautismo'), body: t('Baptism does not save; it is our public obedience and testimony. Going under the water shows dying to the old life; coming up shows rising to new life in Christ.', 'Hindi ang bautismo ang nagliligtas; ito ay hayag na pagsunod at patotoo. Ang paglubog ay larawan ng pagkamatay sa lumang buhay; ang pag-ahon ay pagkabuhay sa bagong buhay kay Cristo.') },
      { title: t('Questions to the candidate', 'Mga tanong sa kandidato'), say: t('Do you believe that Jesus Christ is the Son of God, who died for your sins and rose again? Have you received him as your Lord and Savior? Will you follow him all your life?', 'Sumasampalataya ka ba na si Jesu-Cristo ang Anak ng Diyos, na namatay para sa iyong mga kasalanan at muling nabuhay? Tinanggap mo ba siya bilang iyong Panginoon at Tagapagligtas? Susundin mo ba siya habambuhay?'), body: t('The candidate answers "Yes" (Opo) to each.', 'Sasagot ang kandidato ng "Opo" sa bawat tanong.') },
      { title: t('Baptism', 'Pagbabautismo'), say: t('Upon your confession of faith in the Lord Jesus Christ, I baptize you, my brother (sister), in the name of the Father, and of the Son, and of the Holy Spirit.', 'Batay sa iyong pagpapahayag ng pananampalataya sa Panginoong Jesu-Cristo, binabautismuhan kita, kapatid, sa pangalan ng Ama, ng Anak, at ng Espiritu Santo.') },
      { title: t('Welcome and prayer', 'Pagtanggap at panalangin'), body: t('Pray for the newly baptized. The church welcomes them; give a certificate and connect them to a discipleship group.', 'Ipanalangin ang mga bagong bautismado. Tatanggapin sila ng iglesya; bigyan ng sertipiko at iugnay sa isang discipleship group.') },
    ],
  },
  {
    id: 'child-dedication', group: 'ceremony', title: t('Child Dedication', 'Pagtatalaga ng Bata'), meta: t('About 15 minutes, during the service', 'Mga 15 minuto, sa loob ng pagsamba'),
    steps: [
      { title: t('Welcome', 'Pagtawag'), body: t('Call the parents, the child and the sponsors to the front.', 'Tawagin sa harap ang mga magulang, ang bata, at ang mga sponsor.') },
      { title: t('Scripture reading', 'Pagbasa ng Salita'), refs: ['1 Samuel 1:27-28', 'Mark 10:13-16', 'Deuteronomy 6:4-7'] },
      { title: t('Meaning', 'Kahulugan'), body: t('We are not baptizing the child. The parents give the child back to God and promise to raise him or her in the Lord, as Hannah did with Samuel.', 'Hindi natin binabautismuhan ang bata. Inihahandog ng mga magulang ang bata sa Diyos at nangangakong palalakihin siya sa Panginoon, gaya ni Ana kay Samuel.') },
      { title: t('Charge to the parents', 'Pangako ng mga magulang'), say: t('Will you, with God\'s help, raise this child to know and love the Lord, by your teaching, your prayers and your example?', 'Sa tulong ng Diyos, palalakihin ba ninyo ang batang ito upang makilala at ibigin ang Panginoon, sa inyong pagtuturo, panalangin, at halimbawa?'), body: t('Parents answer: "We will, with God\'s help."', 'Sagot ng mga magulang: "Opo, sa tulong ng Diyos."') },
      { title: t('Charge to the sponsors and the church', 'Pangako ng mga sponsor at ng iglesya'), say: t('Will you pray for this child and this family, and help them grow in the faith?', 'Ipapanalangin ba ninyo ang batang ito at ang kanyang pamilya, at tutulungan silang lumago sa pananampalataya?'), body: t('Sponsors and the congregation answer: "We will."', 'Sagot ng mga sponsor at kapulungan: "Opo."') },
      { title: t('Prayer of dedication', 'Panalangin ng pagtatalaga'), body: t('The pastor holds the child or lays a hand on the child, says the full name, and prays.', 'Kakargahin o papatungan ng kamay ng pastor ang bata, babanggitin ang buong pangalan, at mananalangin.'), refs: ['Numbers 6:24-26'] },
      { title: t('Presentation', 'Pagpapakilala'), body: t('Present the child to the church and give the dedication certificate.', 'Ipakilala ang bata sa kapulungan at ibigay ang sertipiko ng pagtatalaga.') },
    ],
  },
  {
    id: 'lords-supper', group: 'ceremony', title: t("Lord's Supper", 'Banal na Hapunan'), meta: t('Communion, after the message', 'Komunyon, pagkatapos ng mensahe'),
    steps: [
      { title: t('Invitation', 'Paanyaya'), body: t('The Lord\'s table is for those who have trusted Christ. Give a moment of quiet for each person to examine their heart and confess sin.', 'Ang hapag ng Panginoon ay para sa mga nanampalataya kay Cristo. Magbigay ng sandaling katahimikan para suriin ng bawat isa ang puso at ipahayag ang kasalanan.'), refs: ['1 Corinthians 11:27-29'] },
      { title: t('Scripture reading', 'Pagbasa ng Salita'), refs: ['1 Corinthians 11:23-26', 'Luke 22:14-20'] },
      { title: t('The bread', 'Ang tinapay'), body: t('Pray and give thanks for the bread, then serve it.', 'Manalangin at magpasalamat para sa tinapay, saka ipamahagi.'), say: t('The Lord Jesus, on the night he was betrayed, took bread, gave thanks, broke it and said, "This is my body, which is for you; do this in remembrance of me." Let us eat together.', 'Ang Panginoong Jesus, nang gabing siya ay ipagkanulo, ay dumampot ng tinapay, nagpasalamat, pinagputul-putol ito at sinabi, "Ito ang aking katawan na para sa inyo; gawin ninyo ito sa pag-alala sa akin." Sabay-sabay tayong kumain.') },
      { title: t('The cup', 'Ang saro'), body: t('Pray and give thanks for the cup, then serve it.', 'Manalangin at magpasalamat para sa saro, saka ipamahagi.'), say: t('In the same way he took the cup and said, "This cup is the new covenant in my blood; do this, as often as you drink it, in remembrance of me." Let us drink together.', 'Gayundin, kinuha niya ang saro at sinabi, "Ang sarong ito ang bagong tipan sa aking dugo; gawin ninyo ito, sa tuwing iinumin ninyo, sa pag-alala sa akin." Sabay-sabay tayong uminom.') },
      { title: t('Closing', 'Pagtatapos'), body: t('A song of thanksgiving and a closing prayer.', 'Isang awit ng pasasalamat at pangwakas na panalangin.'), refs: ['1 Corinthians 11:26'] },
    ],
  },
  {
    id: 'house-blessing', group: 'ceremony', title: t('House Blessing', 'Pagtatalaga ng Bahay'), meta: t('At the family\'s new home', 'Sa bagong tahanan ng pamilya'),
    steps: [
      { title: t('Gathering and opening song', 'Pagtitipon at awit'), body: t('Family, neighbors and church members gather inside the house.', 'Magtitipon sa loob ng bahay ang pamilya, mga kapitbahay at mga kapatiran.') },
      { title: t('Scripture reading', 'Pagbasa ng Salita'), refs: ['Psalms 127:1', 'Joshua 24:15', 'Matthew 7:24-25'] },
      { title: t('Message', 'Mensahe'), body: t('A house is built with wood and stone; a home is built on Christ. Encourage the family to make the house a place of prayer, the Word and hospitality.', 'Ang bahay ay itinatayo sa kahoy at bato; ang tahanan ay itinatayo kay Cristo. Hikayatin ang pamilya na gawing lugar ng panalangin, Salita at pagtanggap sa kapwa ang bahay.') },
      { title: t('Family commitment', 'Pangako ng pamilya'), say: t('As for me and my household, we will serve the Lord.', 'Ako at ang aking sambahayan ay maglilingkod sa Panginoon.') },
      { title: t('Prayer of dedication', 'Panalangin ng pagtatalaga'), body: t('Pray for the home, for protection, for peace among the family, and for the people who will visit. The pastor may pray at the door and in the main rooms.', 'Ipanalangin ang tahanan, ang pag-iingat, ang kapayapaan sa pamilya, at ang mga bibisita. Maaaring manalangin ang pastor sa pintuan at sa mga pangunahing silid.'), refs: ['Numbers 6:24-26'] },
      { title: t('Fellowship', 'Salu-salo'), body: t('Close with a song and share the meal the family prepared.', 'Tapusin sa isang awit at pagsaluhan ang inihandang pagkain ng pamilya.') },
    ],
  },
  {
    id: 'wake', group: 'ceremony', title: t('Wake Service', 'Pagsamba sa Lamay'), meta: t('An evening at the wake, about 45 minutes', 'Isang gabi sa lamay, mga 45 minuto'),
    steps: [
      { title: t('Opening song and prayer', 'Awit at panalangin'), body: t('Choose songs of comfort and hope. Pray for the family by name.', 'Pumili ng mga awit ng kaaliwan at pag-asa. Ipanalangin ang pamilya, banggitin ang kanilang pangalan.') },
      { title: t('Scripture reading', 'Pagbasa ng Salita'), refs: ['Psalms 23:1-6', 'John 14:1-6', 'Psalms 46:1-3'] },
      { title: t('Remembering the life', 'Pag-alala sa buhay'), body: t('Invite family and friends to share short memories and thanksgiving for the life of the departed.', 'Anyayahan ang pamilya at mga kaibigan na magbahagi ng maikling alaala at pasasalamat sa buhay ng yumao.') },
      { title: t('Message of hope', 'Mensahe ng pag-asa'), body: t('Keep it short and gentle. Point to Jesus, the resurrection and the life. Give a clear, kind invitation to trust him.', 'Maikli at mahinahon. Ituro si Jesus, ang muling pagkabuhay at ang buhay. Magbigay ng malinaw at magiliw na paanyaya na manalig sa kanya.'), refs: ['John 11:25-26'] },
      { title: t('Prayer for the family', 'Panalangin para sa pamilya'), body: t('Pray for comfort, strength and provision. Ask how the church can help in the coming days.', 'Ipanalangin ang kaaliwan, kalakasan at pangangailangan. Itanong kung paano makatutulong ang iglesya sa mga susunod na araw.'), refs: ['2 Corinthians 1:3-4'] },
    ],
  },
  {
    id: 'funeral', group: 'ceremony', title: t('Funeral and Burial', 'Libing'), meta: t('Last service and graveside', 'Huling pagsamba at sa libingan'),
    steps: [
      { title: t('Opening words', 'Pambungad'), say: t('Jesus said, "I am the resurrection and the life. Whoever believes in me will live, even though he dies." We gather to worship God, to give thanks for the life of our brother (sister), and to comfort one another.', 'Sinabi ni Jesus, "Ako ang muling pagkabuhay at ang buhay. Ang sumasampalataya sa akin, kahit mamatay ay mabubuhay." Nagtitipon tayo upang sumamba sa Diyos, magpasalamat sa buhay ng ating kapatid, at aliwin ang isa\'t isa.') },
      { title: t('Scripture reading', 'Pagbasa ng Salita'), refs: ['1 Thessalonians 4:13-18', '1 Corinthians 15:51-57', 'Revelation 21:3-4'] },
      { title: t('Eulogy', 'Pag-alala sa buhay'), body: t('A family member or friend shares the life story of the departed.', 'Ibabahagi ng isang kapamilya o kaibigan ang kuwento ng buhay ng yumao.') },
      { title: t('Message', 'Mensahe'), body: t('Christ has defeated death. We grieve, but not as those who have no hope.', 'Nilupig ni Cristo ang kamatayan. Tayo ay nalulungkot, ngunit hindi gaya ng mga walang pag-asa.') },
      { title: t('Committal at the grave', 'Paghahatid sa libingan'), say: t('We now commit the body of our brother (sister) to the ground, earth to earth, dust to dust, in sure and certain hope of the resurrection to eternal life through our Lord Jesus Christ.', 'Ipinagkakatiwala namin ngayon ang katawan ng aming kapatid sa lupa, lupa sa lupa, alabok sa alabok, sa tiyak na pag-asa ng muling pagkabuhay sa buhay na walang hanggan sa pamamagitan ng ating Panginoong Jesu-Cristo.') },
      { title: t('Benediction', 'Basbas'), refs: ['Numbers 6:24-26', 'Hebrews 13:20-21'] },
    ],
  },
  {
    id: 'installation', group: 'ceremony', title: t('Installation of Officers', 'Pagtatalaga ng mga Opisyal'), meta: t('Church officers and ministry leaders', 'Mga opisyal at lider ng ministeryo'),
    steps: [
      { title: t('Calling the officers', 'Pagtawag sa mga opisyal'), body: t('Call each officer to the front by name and position.', 'Tawagin sa harap ang bawat opisyal, banggitin ang pangalan at katungkulan.') },
      { title: t('Scripture reading', 'Pagbasa ng Salita'), refs: ['1 Timothy 3:1-13', '1 Peter 5:1-4', 'Colossians 3:23-24'] },
      { title: t('Charge to the officers', 'Pangako ng mga opisyal'), say: t('Will you serve the Lord and this church faithfully, humbly and with a good example, as stewards who will give account to God?', 'Maglilingkod ba kayo sa Panginoon at sa iglesyang ito nang tapat, mapagpakumbaba at may mabuting halimbawa, bilang mga katiwalang mananagot sa Diyos?'), body: t('Officers answer: "We will, with God\'s help."', 'Sagot ng mga opisyal: "Opo, sa tulong ng Diyos."') },
      { title: t('Charge to the church', 'Pangako ng iglesya'), say: t('Will you receive these servants, pray for them and support them in their work?', 'Tatanggapin ba ninyo ang mga lingkod na ito, ipapanalangin, at susuportahan sa kanilang gawain?') },
      { title: t('Prayer of installation', 'Panalangin ng pagtatalaga'), body: t('The pastor and elders may lay hands on the officers and pray.', 'Maaaring ipatong ng pastor at ng matatanda ang kanilang kamay sa mga opisyal at manalangin.'), refs: ['Acts 6:6'] },
    ],
  },
];

export const guides: HelpPage[] = [
  {
    id: 'visit-sick', group: 'guide', title: t('Visiting the Sick', 'Pagdalaw sa May Sakit'), meta: t('Hospital or home visit', 'Sa ospital o sa bahay'),
    steps: [
      { title: t('Keep it short', 'Maikli lang'), body: t('Fifteen minutes is usually enough. Follow hospital rules, wash your hands, and do not visit if you are sick.', 'Karaniwang sapat na ang 15 minuto. Sundin ang patakaran ng ospital, maghugas ng kamay, at huwag dumalaw kung ikaw ay may sakit.') },
      { title: t('Listen first', 'Makinig muna'), body: t('Ask how they are feeling and what worries them. Do not give medical advice or explain why they are sick.', 'Itanong ang kanilang pakiramdam at ang ikinababahala nila. Huwag magbigay ng payong medikal o magpaliwanag kung bakit sila nagkasakit.') },
      { title: t('Read a short passage', 'Magbasa ng maikling talata'), refs: ['Psalms 23:1-4', 'Isaiah 41:10', 'James 5:14-15', 'Philippians 4:6-7'] },
      { title: t('Pray with them', 'Manalangin kasama nila'), body: t('Pray for healing, peace, the doctors and the family. Hold their hand if it is welcome.', 'Ipanalangin ang paggaling, kapayapaan, ang mga doktor at ang pamilya. Hawakan ang kanilang kamay kung gusto nila.') },
      { title: t('Follow up', 'Balikan'), body: t('Tell the church prayer team (with permission) and see what practical help the family needs.', 'Ipaalam sa prayer team ng iglesya (kung pumayag sila) at alamin kung anong tulong ang kailangan ng pamilya.') },
    ],
  },
  {
    id: 'comfort-grieving', group: 'guide', title: t('Comforting the Grieving', 'Pag-aliw sa Nagdadalamhati'), meta: t('After a death in the family', 'Pagkatapos mamatayan'),
    steps: [
      { title: t('Be present', 'Samahan sila'), body: t('Your presence matters more than your words. It is fine to sit quietly.', 'Mas mahalaga ang iyong presensya kaysa sa iyong salita. Ayos lang na tahimik na umupo kasama nila.') },
      { title: t('Avoid easy answers', 'Iwasan ang madaling sagot'), body: t('Avoid "God needed another angel" or "I know how you feel." Say instead: "I am sorry. I am here. I am praying for you."', 'Iwasan ang "Kailangan siya ng Diyos sa langit" o "Alam ko ang nararamdaman mo." Sabihin na lang: "Nakikiramay ako. Narito ako. Ipinapanalangin kita."') },
      { title: t('Words of comfort', 'Mga salitang pang-aliw'), refs: ['Psalms 34:18', 'Matthew 5:4', '2 Corinthians 1:3-4', 'Revelation 21:4'] },
      { title: t('Keep checking in', 'Patuloy na kumustahin'), body: t('Grief is hardest weeks after the funeral. Visit or message after 1 week, 1 month, and on the first anniversary.', 'Pinakamabigat ang dalamhati ilang linggo pagkatapos ng libing. Dumalaw o mag-message pagkalipas ng 1 linggo, 1 buwan, at sa unang anibersaryo.') },
    ],
  },
  {
    id: 'presiding', group: 'guide', title: t('Presiding a Service', 'Pangunguna sa Pagsamba'), meta: t('For presiders and worship leaders', 'Para sa presider at worship leader'),
    steps: [
      { title: t('Prepare the order', 'Ihanda ang daloy'), body: t('Check the setlist, special number, announcements and who reads the Scripture before Sunday.', 'Tingnan bago mag-Linggo ang setlist, special number, mga patalastas at kung sino ang babasa ng Salita.') },
      { title: t('Arrive early and pray', 'Dumating nang maaga at manalangin'), body: t('Pray with the musicians, the AVP team and the preacher before the service.', 'Manalangin kasama ang mga musikero, AVP team at ang mangangaral bago magsimula.') },
      { title: t('Call to worship', 'Panawagan sa pagsamba'), refs: ['Psalms 95:1-7', 'Psalms 100:1-5', 'Psalms 122:1'] },
      { title: t('Keep transitions smooth', 'Maayos na paglipat'), body: t('Short, clear words between parts. Point people to God, not to yourself.', 'Maikli at malinaw na salita sa pagitan ng bawat bahagi. Ituro ang tao sa Diyos, hindi sa sarili.') },
    ],
  },
  {
    id: 'sermon-prep', group: 'guide', title: t('Preparing a Sermon', 'Paghahanda ng Sermon'), meta: t('A simple weekly routine', 'Simpleng lingguhang gawi'),
    steps: [
      { title: t('Pray and choose the text', 'Manalangin at pumili ng teksto'), body: t('Start early in the week. Read the passage many times, in more than one version.', 'Magsimula nang maaga sa linggo. Basahin ang talata nang maraming beses, sa higit sa isang bersyon.') },
      { title: t('Find the main idea', 'Hanapin ang pangunahing punto'), body: t('What did it mean to the first readers? Say the main point in one sentence. Use Study (Greek/Hebrew, cross-references, commentary) in the Bible tab.', 'Ano ang kahulugan nito sa unang mga mambabasa? Sabihin ang pangunahing punto sa isang pangungusap. Gamitin ang Study (Griyego/Hebreo, cross-references, komentaryo) sa Bible.') },
      { title: t('Outline and apply', 'Gumawa ng balangkas at aplikasyon'), body: t('Two to four points that come from the text. For each, ask: what should we believe, and what should we do?', 'Dalawa hanggang apat na punto na mula sa teksto. Sa bawat isa, itanong: ano ang dapat nating paniwalaan, at ano ang dapat nating gawin?') },
      { title: t('Post the outline', 'I-post ang balangkas'), body: t('Post it in Outlines before Sunday so the AVP team can project it.', 'I-post sa Outlines bago mag-Linggo para maipakita ng AVP team.'), refs: ['2 Timothy 4:2', '2 Timothy 2:15'] },
    ],
  },
  {
    id: 'new-believer', group: 'guide', title: t('Caring for a New Believer', 'Pag-aalaga sa Bagong Mananampalataya'), meta: t('The first weeks after salvation', 'Mga unang linggo pagkatapos maligtas'),
    steps: [
      { title: t('Assurance of salvation', 'Katiyakan ng kaligtasan'), refs: ['John 10:27-29', '1 John 5:11-13', 'Ephesians 2:8-9'] },
      { title: t('Daily habits', 'Araw-araw na gawi'), body: t('Help them start a reading plan in the app, pray daily, and attend Sunday service and a small group.', 'Tulungan silang magsimula ng reading plan sa app, manalangin araw-araw, at dumalo sa pagsamba at small group.') },
      { title: t('Next steps', 'Mga susunod na hakbang'), body: t('Talk about baptism, and pair them with a mature believer who meets with them every week.', 'Pag-usapan ang bautismo, at ipares sila sa isang matatag na mananampalataya na makikipagkita sa kanila linggu-linggo.'), refs: ['Matthew 28:19-20'] },
    ],
  },
  {
    id: 'leading-to-christ', group: 'guide', title: t('Leading Someone to Christ', 'Pag-akay kay Cristo'), meta: t('A short Gospel outline', 'Maikling balangkas ng Ebanghelyo'),
    steps: [
      { title: t('God loves you', 'Mahal ka ng Diyos'), refs: ['John 3:16'] },
      { title: t('All have sinned', 'Lahat ay nagkasala'), refs: ['Romans 3:23', 'Romans 6:23'] },
      { title: t('Christ died for us', 'Namatay si Cristo para sa atin'), refs: ['Romans 5:8', '1 Peter 3:18'] },
      { title: t('Receive him by faith', 'Tanggapin siya sa pananampalataya'), refs: ['John 1:12', 'Romans 10:9-10'] },
      { title: t('A simple prayer', 'Isang simpleng panalangin'), say: t('Lord Jesus, I know I am a sinner. Thank you for dying for my sins and rising again. I turn from my sins and receive you as my Lord and Savior. Amen.', 'Panginoong Jesus, alam kong ako ay makasalanan. Salamat sa pagkamatay mo para sa aking mga kasalanan at sa muli mong pagkabuhay. Tumatalikod ako sa aking kasalanan at tinatanggap kita bilang aking Panginoon at Tagapagligtas. Amen.') },
    ],
  },
];

export const occasions: Occasion[] = [
  { id: 'birthday', title: t('Birthday', 'Kaarawan'), refs: ['Psalms 90:12', 'Psalms 139:13-16', 'Jeremiah 29:11', 'Numbers 6:24-26'] },
  { id: 'anniversary', title: t('Wedding anniversary', 'Anibersaryo ng kasal'), refs: ['Ecclesiastes 4:9-12', '1 Corinthians 13:4-7', 'Ruth 1:16', 'Colossians 3:14'] },
  { id: 'sickness', title: t('Sickness', 'Pagkakasakit'), refs: ['Psalms 103:2-4', 'Isaiah 53:5', 'James 5:14-15', 'Jeremiah 17:14'] },
  { id: 'grief', title: t('Grief and loss', 'Pagdadalamhati'), refs: ['Psalms 34:18', 'John 14:1-3', '1 Thessalonians 4:13-14', 'Revelation 21:4'] },
  { id: 'fear', title: t('Fear and worry', 'Takot at pag-aalala'), refs: ['Isaiah 41:10', 'Philippians 4:6-7', 'Matthew 6:34', '1 Peter 5:7'] },
  { id: 'new-home', title: t('New home', 'Bagong tahanan'), refs: ['Psalms 127:1', 'Joshua 24:15', 'Proverbs 24:3-4'] },
  { id: 'new-year', title: t('New year', 'Bagong taon'), refs: ['Lamentations 3:22-23', 'Isaiah 43:18-19', 'Proverbs 3:5-6'] },
  { id: 'graduation', title: t('Graduation', 'Pagtatapos sa pag-aaral'), refs: ['Proverbs 16:3', 'Jeremiah 29:11', 'Colossians 3:23', 'Philippians 1:6'] },
  { id: 'travel', title: t('Travel and OFW send-off', 'Paglalakbay at pag-alis ng OFW'), refs: ['Psalms 121:7-8', 'Joshua 1:9', 'Numbers 6:24-26'] },
  { id: 'thanksgiving', title: t('Thanksgiving', 'Pasasalamat'), refs: ['Psalms 100:4-5', '1 Thessalonians 5:16-18', 'Psalms 103:1-2'] },
  { id: 'christmas', title: t('Christmas', 'Pasko'), refs: ['Isaiah 9:6', 'Luke 2:10-11', 'John 1:14'] },
  { id: 'easter', title: t('Easter', 'Muling Pagkabuhay'), refs: ['Matthew 28:5-6', '1 Corinthians 15:3-4', 'John 11:25'] },
  { id: 'mothers-fathers', title: t("Mother's and Father's Day", 'Araw ng mga Ina at Ama'), refs: ['Proverbs 31:28-30', 'Exodus 20:12', 'Ephesians 6:1-4'] },
  { id: 'ministry', title: t('Encouragement for ministry', 'Lakas ng loob sa ministeryo'), refs: ['Galatians 6:9', '1 Corinthians 15:58', 'Isaiah 40:31'] },
];

export const allPages = [...ceremonies, ...guides];

/** Plain text of one page, for Copy and Share. */
export function pageText(page: HelpPage, language: HelpsLanguage): string {
  const lines = [page.title[language], page.meta[language], ''];
  page.steps.forEach((step, index) => {
    lines.push(`${index + 1}. ${step.title[language]}`);
    if (step.body) lines.push(step.body[language]);
    if (step.say) lines.push(`"${step.say[language]}"`);
    if (step.refs?.length) lines.push(step.refs.join('; '));
    lines.push('');
  });
  return lines.join('\n').trim();
}

const escapeHtml = (value: string) => value.replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char]!));

/** One heading per step, so Present shows one step per screen. */
export function pageHtml(page: HelpPage, language: HelpsLanguage): string {
  return page.steps.map((step, index) => [
    `<h2>${index + 1}. ${escapeHtml(step.title[language])}</h2>`,
    step.body ? `<p>${escapeHtml(step.body[language])}</p>` : '',
    step.say ? `<blockquote><p>${escapeHtml(step.say[language])}</p></blockquote>` : '',
    step.refs?.length ? `<p><em>${escapeHtml(step.refs.join(' · '))}</em></p>` : '',
  ].join('')).join('');
}

/** Search across titles, steps and references in both languages. */
export function matchesQuery(page: HelpPage | Occasion, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const parts: string[] = [page.title.en, page.title.tl];
  if ('steps' in page) {
    parts.push(page.meta.en, page.meta.tl);
    for (const step of page.steps) parts.push(step.title.en, step.title.tl, step.body?.en ?? '', step.body?.tl ?? '', step.say?.en ?? '', step.say?.tl ?? '', ...(step.refs ?? []));
  } else parts.push(...page.refs);
  return parts.join(' ').toLowerCase().includes(needle);
}
