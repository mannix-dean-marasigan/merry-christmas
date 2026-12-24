// Everything personal lives here. Edit the text between the quotes / backticks.
const LETTER = {
  to: "Noelle",
  from: "Mannix",
  initial: "M",              // pressed into the wax seal
  postmark: "25 DEC 2026",

  sounds: true,              // paper, wax and envelope sounds
  music: false,              // set to true and a music box plays Silent Night once the seal breaks
  song: "",                  // or put your own file in this folder and name it here, e.g. "song.mp3"

  // A photo tucked inside the letter. Put the picture in this folder and name it here.
  // Leave it as "" for no photo.
  photo: "photo1.jpg",
  photoCaption: "Yoshi & Mario",
  photoNote: "",

  // More things tucked inside. Use "" or false to leave one out.
  photo2: "photo2.jpg",
  photo2Caption: "CEO & CMO",
  photo2Note: "",
  ticket: "",                // a ticket stub, e.g. { title: "Admit one", line: "Where", date: "When" }
  flower: false,             // a pressed flower
  sprig: true,               // a sprig of spruce

  // The seal will not peel before this day and time (year-month-day hour:minute, 24-hour clock), by the clock
  // on her phone. Without a time it means midnight.
  // To try the whole letter before then, add ?open to the end of the address. Use "" for no waiting.
  openOn: "2026-12-24 21:00",

  // A blank card she can write back on. replyTo can be an email address, a phone number, or a chat link
  // such as "https://m.me/yourname". Anyone with the page can read it. Left empty, she copies her message instead.
  reply: false,
  replyTo: "",

  // Leave an empty line between paragraphs.
  // Wrap a word in ~~two squiggles~~ to cross it out, like a real slip of the pen.
  body: `Merry Christmas Noelle,

Thank you for being such a wonderful friend, and for always understanding me. Thank you for making my last few months of this year meaningful and fun. Like those late nights on GMeet when we were supposed to be working but ended up just goofing around.

Yk this is our last Christmas as a child, and adults na tayo next Christmas, so I hope you cherish this one with your family and friends.

I hope you know that, just because you could be more, does not mean that you are not enough. I'm really proud of you Noelle.

You're the best business partner and one of the best teammates I've had. Somewhere along the way, you became one of my best friends too. I'm really lucky I got all of that in one person. Owshi podium sweep HAHAHAHA. Anyways, I'm always here for you if you need anything.`,
  signature: "Mannix",
  ps: "P.S. I use AI for everything, but not for this one."
};
