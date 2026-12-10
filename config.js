// Board Game Buddies settings.
// apiUrl: the Apps Script web app address (ends in /exec) from appscript/Code.gs.
//         Leave it empty and the site runs in preview mode, saving only in this browser.
window.BGB_CONFIG = {
  apiUrl: 'https://script.google.com/macros/s/AKfycbyBF2ZVOSkrqKuJIVm3sK7cRrLtiVPhtQTfY2RvSWXfqtaRt55yuw4MWt1cVkmTO2iR/exec',
  siteUrl: 'https://gmitch.github.io/bgb/',
  buddies: ['Mitch', 'Judy', 'Callie', 'Debbie', 'Kendra', 'Joe'],
  games: [
    { name: 'Swoop', lowWins: true, blurb: 'Lowest total wins. Score each round here.' },
    { name: 'Flip 7', lowWins: false, target: 200, url: 'https://gmitch.github.io/flip7-scorer/',
      blurb: 'First to 200. Open the Flip 7 scorer, or keep score here.' }
  ]
};
