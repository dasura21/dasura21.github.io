// Game-composition sources and CC BY 4.0 attribution are in /2047/music-credits.html.
export const MUSIC_CLIPS=[
  {src:'../media/game-music/cyberpunk-city.mp3',title:'Cyberpunk City',artist:'Eric Matyas',source:'https://opengameart.org/content/cyberpunk-city-looping'},
  {src:'../media/game-music/future-noir.mp3',title:'Future Noir',artist:'Eric Matyas',source:'https://opengameart.org/content/future-noir-looping'},
  {src:'../media/game-music/endless-cyber-runner.mp3',title:'Endless Cyber Runner',artist:'Eric Matyas',source:'https://opengameart.org/content/endless-cyber-runner-looping'},
];

// Existing edits of the supplied instrumental mix, streamed one clip at a time.
export const INSTRUMENTAL_SEGMENTS=Array.from({length:23},(_,i)=>
  '../media/2047-music/mix-'+String(i).padStart(2,'0')+'.mp3');
