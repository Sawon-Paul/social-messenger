// Sample people, posts and messages for "npm run demo". Everyone's password is "demo1234".
const u = (n) => `${String(n).repeat(8)}-0000-4000-8000-000000000000`, ago = (min) => new Date(Date.now() - min * 6e4).toISOString()
const people = [[1, 'Nadia Rahman', 'nadia', 'Film cameras, long walks, too much tea.'], [2, 'Rafiq Hasan', 'rafiq', 'Weekend cyclist.'], [3, 'Tania Akter', 'tania_a', null], [4, 'Arif Chowdhury', 'arif', null], [5, 'Mitu Das', 'mitu', 'Birds, mostly.'], [6, 'Sabbir Ahmed', 'sabbir', null]]
// Small drawn scenes stand in for photos
const scene = (sky, sun, hill, near, x = 520) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 560"><defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="${sky[0]}"/><stop offset="1" stop-color="${sky[1]}"/></linearGradient></defs><path fill="url(#g)" d="M0 0h800v560H0z"/><circle cx="${x}" cy="210" r="58" fill="${sun}"/><path fill="${hill}" d="M0 380q160-120 330-40t470-70v290H0z"/><path fill="${near}" d="M0 460q220-70 420 0t380-30v130H0z"/></svg>`)}`
const river = scene(['#f7a35c', '#f9dcb0'], '#fff3d1', '#8c4a3c', '#3b2430'), sea = scene(['#7fb7c9', '#dcebe6'], '#fffbe8', '#2f6d78', '#143c46', 220), dusk = scene(['#3b2a5c', '#d8707c'], '#ffd9a0', '#4a2b52', '#1d1430'), field = scene(['#9fd0e8', '#eef6df'], '#ffe98a', '#6c9a4a', '#2f5a34', 640)
const post = (n, a, min, content, image_url = null) => ({ id: `post-${n}`, author_id: u(a), content, image_url, created_at: ago(min) })
const story = (n, a, min, media_url) => ({ id: `story-${n}`, user_id: u(a), media_url, media_type: 'image', created_at: ago(min), expires_at: ago(min - 1440) })
let id = 0
const msg = (a, b, min, content, is_read = true) => ({ id: `m${++id}`, sender_id: u(a), receiver_id: u(b), content, is_read, created_at: ago(min) })
const friends = (db, a, b) => db.friends.some((f) => (f.user1 === a && f.user2 === b) || (f.user1 === b && f.user2 === a))
const notify = (api, to, from, type, metadata = {}) => to !== from && api.insert('notifications', { user_id: to, from_user_id: from, type, title: type, message: type, metadata, is_read: false })

export default {
  hint: 'Log in as nadia@example.com or rafiq@example.com, password demo1234. Use two browsers to message and call yourself.',
  env: { NEXT_PUBLIC_STUN_URL: '' },
  users: people.map(([n, full_name, username]) => ({ id: u(n), email: `${username.split('_')[0]}@example.com`, password: 'demo1234', user_metadata: { full_name, username } })),
  fks: { friend_requests: { from_user: 'profiles', to_user: 'profiles' }, friends: { user1: 'profiles', user2: 'profiles' }, posts: { author_id: 'profiles' }, post_likes: { post_id: 'posts', user_id: 'profiles' }, post_comments: { post_id: 'posts', user_id: 'profiles' }, stories: { user_id: 'profiles' }, notifications: { user_id: 'profiles', from_user_id: 'profiles' } },
  defaults: { messages: { is_read: false }, friend_requests: { status: 'pending' }, posts: { image_url: null } },
  unique: { post_likes: [['post_id', 'user_id']], friend_requests: [['from_user', 'to_user']] },
  onSignup: (user, api) => api.insert('profiles', { id: user.id, email: user.email, full_name: user.user_metadata.full_name, username: user.user_metadata.username, avatar_url: null, bio: null }),
  privateBuckets: ['stories'],
  canRead: (name, user, db) => { const owner = name.split('/')[1]; return owner === user.id || db.stories.some((s) => s.user_id === owner && Date.parse(s.expires_at) > Date.now() && s.media_url.endsWith(`/${name}`) && friends(db, owner, user.id)) },
  // The same rules as supabase/migrations
  rls: (table, row, user, op, db) => {
    if (!user) return false
    const me = user.id
    switch (table) {
      case 'profiles': return op === 'select' || (op === 'update' && row.id === me)
      case 'friend_requests': return op === 'insert' ? row.from_user === me && row.status !== 'accepted' && !friends(db, me, row.to_user) : op === 'update' ? row.to_user === me : [row.from_user, row.to_user].includes(me)
      case 'friends': return ['select', 'delete'].includes(op) && [row.user1, row.user2].includes(me)
      case 'posts': return op === 'select' || row.author_id === me
      case 'post_likes': case 'post_comments': return op === 'select' || row.user_id === me
      case 'messages': return op === 'insert' ? row.sender_id === me && friends(db, me, row.receiver_id) : op === 'update' ? row.receiver_id === me : op === 'select' && [row.sender_id, row.receiver_id].includes(me)
      case 'stories': return op === 'select' ? row.user_id === me || friends(db, me, row.user_id) : row.user_id === me
      case 'notifications': return op !== 'insert' && row.user_id === me
      case 'call_signals': return op === 'insert' ? row.from_user === me && friends(db, me, row.to_user) : row.to_user === me
    }
    return false
  },
  after: (table, op, row, api, before) => {
    const author = (pid) => api.db.posts.find((p) => p.id === pid)?.author_id
    if (table === 'friend_requests' && op === 'insert') notify(api, row.to_user, row.from_user, 'friend_request')
    if (table === 'friend_requests' && op === 'update' && row.status === 'accepted' && before.status !== 'accepted') { api.insert('friends', { user1: row.from_user, user2: row.to_user }); notify(api, row.from_user, row.to_user, 'friend_accepted') }
    if (table === 'friends' && op === 'delete') api.db.friend_requests = api.db.friend_requests.filter((r) => ![r.from_user, r.to_user].every((x) => [row.user1, row.user2].includes(x)))
    if (table === 'post_likes' && op === 'insert') notify(api, author(row.post_id), row.user_id, 'post_like', { post_id: row.post_id })
    if (table === 'post_comments' && op === 'insert') notify(api, author(row.post_id), row.user_id, 'comment', { post_id: row.post_id })
  },
  tables: {
    profiles: people.map(([n, full_name, username, bio]) => ({ id: u(n), full_name, username, bio, email: `${username}@example.com`, avatar_url: null })),
    friends: [[1, 2], [3, 1], [1, 4]].map(([a, b], i) => ({ id: `f${i}`, user1: u(a), user2: u(b), created_at: ago(9999) })),
    friend_requests: [{ id: 'fr1', from_user: u(5), to_user: u(1), status: 'pending', created_at: ago(90) }],
    posts: [post(1, 2, 34, 'The river road was worth the 5 am alarm.', river), post(2, 3, 260, 'Does anyone still have the group photo from the science fair? Mine is lost.'), post(3, 1, 1500, 'Last light in Cox’s Bazar', dusk), post(4, 4, 3000, 'New bike day', field), post(5, 6, 700, 'Selling two concert tickets for Friday. Message me.'), ...Array.from({ length: 10 }, (_, i) => post(10 + i, 2, 8000 + i * 900, `Ride number ${20 - i}`))],
    post_likes: [[1, 3], [1, 4], [3, 2], [3, 3], [3, 4], [4, 1]].map(([p, a], i) => ({ id: `l${i}`, post_id: `post-${p}`, user_id: u(a) })),
    post_comments: [{ id: 'c1', post_id: 'post-1', user_id: u(3), content: 'Take me next time!', created_at: ago(20) }],
    stories: [story(1, 2, 200, sea), story(2, 2, 90, river), story(3, 3, 300, field), story(4, 4, 2000, dusk)],
    messages: [...Array.from({ length: 50 }, (_, i) => msg(i % 2 ? 1 : 3, i % 2 ? 3 : 1, 20000 - i * 5, `Older message ${i + 1}`)), msg(2, 1, 1500, 'Did the film come back from the lab?'), msg(1, 2, 1490, 'Yes! Half of it is light leaks. I love it.'), msg(2, 1, 40, 'Bring the prints on Friday', false), msg(3, 1, 400, 'Call me when you’re free')],
    notifications: [{ id: 'n1', user_id: u(1), from_user_id: u(5), type: 'friend_request', is_read: false, created_at: ago(90), metadata: {} }, { id: 'n2', user_id: u(1), from_user_id: u(3), type: 'post_like', is_read: true, created_at: ago(1400), metadata: { post_id: 'post-3' } }],
    call_signals: [], online_status: [],
  },
}
