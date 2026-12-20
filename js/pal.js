// Pip the platypus. Drawn as SVG so it looks the same on every phone.
// Storybook style: flowing outlined shapes, a proper duck bill with a jaw that moves when
// Pip talks, webbed hands and feet, and a flat paddle tail. No ids inside, so any number
// of Pips can be on screen at once.
const PAL = (() => {
  const COLORS = {
    brown: { body: '#A8744F', dark: '#6F4932', belly: '#F2DCBD', cheek: '#F27C8C' },
    blue: { body: '#5E93C4', dark: '#3B6A97', belly: '#DDEDF8', cheek: '#FF8FAE' },
    rose: { body: '#DE7F96', dark: '#AE566E', belly: '#FCE3E8', cheek: '#FF5C82' },
    gold: { body: '#E3A73A', dark: '#A8771B', belly: '#FCEECB', cheek: '#F2705E' },
    mint: { body: '#4FB8A2', dark: '#2F8A76', belly: '#DDF4EE', cheek: '#FF8A9E' },
    purple: { body: '#9D7EDB', dark: '#6F54AE', belly: '#ECE4FB', cheek: '#FF86B4' }
  };
  const HATS = ['🎩', '👑', '🧢', '🎀', '🌸', '🎓', '👒', '⛑️'];
  const BOX = '-10 -8 220 224';
  const BILL = '#5D6588', BILL_DK = '#3F4563', INK = '#2A2742';

  // Inner drawing. state: idle | happy | think | sleep | eat
  function g({ color = 'brown', hat = null } = {}, state = 'idle') {
    const c = COLORS[color] || COLORS.brown;
    const line = `stroke="${c.dark}" stroke-width="3.6" stroke-linejoin="round" stroke-linecap="round"`;
    return `<g class="pal" data-s="${state}">
      <ellipse cx="102" cy="203" rx="66" ry="7" fill="#1E2A3A" opacity=".13"/>
      <g class="p-tail">
        <path d="M144 170 C158 154 188 148 204 158 C216 166 211 184 194 190 C176 196 154 190 144 180 Z" fill="${c.dark}" ${line}/>
        <g stroke="#000" stroke-opacity=".16" stroke-width="2" stroke-linecap="round" fill="none">
          <path d="M163 163 L182 186"/><path d="M177 157 L198 182"/><path d="M191 157 L205 174"/>
          <path d="M160 181 L186 160"/><path d="M172 188 L201 164"/>
        </g>
      </g>
      <g class="p-body">
        <path d="M89 42 C86 30 93 24 98 33 C100 21 110 22 109 34 C114 27 121 31 114 41 Z" fill="${c.body}" ${line}/>
        <g class="p-arm p-arm-l"><path d="M50 117 C35 119 23 134 23 149 C23 160 32 165 39 161 C45 158 50 150 53 141 Z" fill="${c.dark}" ${line}/>
          <path d="M29 154 l3 -4 M35 157 l2 -5" stroke="#000" stroke-opacity=".2" stroke-width="2" stroke-linecap="round"/></g>
        <g class="p-arm p-arm-r"><path d="M150 117 C165 119 177 134 177 149 C177 160 168 165 161 161 C155 158 150 150 147 141 Z" fill="${c.dark}" ${line}/>
          <path d="M171 154 l-3 -4 M165 157 l-2 -5" stroke="#000" stroke-opacity=".2" stroke-width="2" stroke-linecap="round"/></g>
        <path d="M100 38 C130 38 156 54 158 84 C159 103 152 112 154 125 C156 140 166 148 164 164 C162 182 136 189 100 189 C64 189 38 182 36 164 C34 148 44 140 46 125 C48 112 41 103 42 84 C44 54 70 38 100 38 Z" fill="${c.body}" ${line}/>
        <g class="p-feet" fill="#5D6588" stroke="#3F4563" stroke-width="3" stroke-linejoin="round">
          <path d="M56 199 C53 190 62 184 74 184 C86 184 94 190 91 199 C89 203 85 203 83 200 C81 204 76 204 74 201 C71 204 67 204 65 200 C62 203 57 203 56 199 Z"/>
          <path d="M109 199 C106 190 115 184 127 184 C139 184 147 190 144 199 C142 203 138 203 136 200 C134 204 129 204 127 201 C124 204 120 204 118 200 C115 203 110 203 109 199 Z"/>
        </g>
        <path d="M150 92 C159 120 162 156 140 182 C152 156 151 122 143 99 Z" fill="#000" opacity=".1"/>
        <path d="M60 64 C68 50 82 44 96 44 C83 50 71 58 65 70 Z" fill="#fff" opacity=".28"/>
        <path d="M100 122 C124 122 144 139 144 159 C144 176 127 185 100 185 C73 185 56 176 56 159 C56 139 76 122 100 122 Z" fill="${c.belly}"/>
        <ellipse cx="57" cy="88" rx="9" ry="6" fill="${c.cheek}" opacity=".5"/><ellipse cx="143" cy="88" rx="9" ry="6" fill="${c.cheek}" opacity=".5"/>
        <g class="p-eyes">
          <ellipse cx="77" cy="70" rx="9.5" ry="11" fill="${INK}"/><circle cx="80.5" cy="65" r="3.6" fill="#fff"/><circle cx="73.5" cy="75" r="1.7" fill="#fff" opacity=".9"/>
          <ellipse cx="123" cy="70" rx="9.5" ry="11" fill="${INK}"/><circle cx="126.5" cy="65" r="3.6" fill="#fff"/><circle cx="119.5" cy="75" r="1.7" fill="#fff" opacity=".9"/>
        </g>
        <g class="p-brows" fill="none" stroke="${c.dark}" stroke-width="3.4" stroke-linecap="round">
          <path class="p-brow-l" d="M66 52 Q76 46 87 51"/><path class="p-brow-r" d="M113 51 Q124 46 134 52"/>
        </g>
        <g class="p-smile" fill="none" stroke="${INK}" stroke-width="4.5" stroke-linecap="round">
          <path d="M67 73 Q77 61 87 73"/><path d="M113 73 Q123 61 133 73"/>
        </g>
        <g class="p-shut" fill="none" stroke="${INK}" stroke-width="4.2" stroke-linecap="round">
          <path d="M67 69 Q77 78 87 69"/><path d="M113 69 Q123 78 133 69"/>
        </g>
        <path d="M76 116 C84 128 116 128 124 116 C122 127 112 132 100 132 C88 132 78 127 76 116 Z" fill="#6B2E48"/>
        <path d="M87 126 C93 122 107 122 113 126 C109 131 91 131 87 126 Z" fill="#F27D95"/>
        <path class="p-jaw" d="M70 114 C78 128 122 128 130 114 C131 125 118 133 100 133 C82 133 69 125 70 114 Z" fill="${BILL_DK}" stroke="${BILL_DK}" stroke-width="2.5" stroke-linejoin="round"/>
        <path d="M74 91 C86 86 114 86 126 91 C138 96 149 101 148 111 C147 120 128 126 100 126 C72 126 53 120 52 111 C51 101 62 96 74 91 Z" fill="${BILL}" stroke="${BILL_DK}" stroke-width="3" stroke-linejoin="round"/>
        <path d="M80 95 C91 90 109 90 120 95" fill="none" stroke="#fff" stroke-opacity=".3" stroke-width="3.5" stroke-linecap="round"/>
        <ellipse cx="90" cy="100" rx="3.4" ry="2.4" fill="${BILL_DK}"/><ellipse cx="110" cy="100" rx="3.4" ry="2.4" fill="${BILL_DK}"/>
        ${hat ? `<text class="p-hat" x="100" y="50" text-anchor="middle" font-size="56">${hat}</text>` : ''}
      </g>
      <g class="p-zzz" fill="#6E6C93" font-weight="700" font-family="Grandstander, Andika, sans-serif"><text x="150" y="52" font-size="24">z</text><text x="170" y="30" font-size="32">z</text></g>
    </g>`;
  }
  const svg = (opts, state, cls = '') => `<svg class="pal-svg ${cls}" viewBox="${BOX}" aria-hidden="true">${g(opts, state)}</svg>`;

  return { COLORS, HATS, BOX, g, svg };
})();
