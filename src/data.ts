import type { Person, Post } from './types'

export const people: Person[] = [
  { id: 'maya', username: 'maya.chen', name: 'Maya Chen', avatar: 'https://images.unsplash.com/photo-1531123897727-8f129e1688ce?w=160&h=160&fit=crop&crop=faces', bio: 'Chasing light, good food & faraway places ✨' },
  { id: 'leo', username: 'leowanders', name: 'Leo Martin', avatar: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=160&h=160&fit=crop&crop=faces', bio: 'Somewhere with a camera and a coffee ☕' },
  { id: 'nina', username: 'nina.flores', name: 'Nina Flores', avatar: 'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=160&h=160&fit=crop&crop=faces', bio: 'Collecting little moments 🌷' },
  { id: 'sam', username: 'samir.jpg', name: 'Samir Patel', avatar: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=160&h=160&fit=crop&crop=faces', bio: 'Life in frames.' },
  { id: 'ella', username: 'ellajune', name: 'Ella Brooks', avatar: 'https://images.unsplash.com/photo-1529139574466-a303027c1d8b?w=160&h=160&fit=crop&crop=faces', bio: 'Making room for more color.' },
  { id: 'oliver', username: 'oliver.in.motion', name: 'Oliver James', avatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=160&h=160&fit=crop&crop=faces', bio: 'On the move, usually outdoors.' },
]

export const initialPosts: Post[] = [
  { id: 'post-coast', user: people[0], image: 'https://images.unsplash.com/photo-1473116763249-2faaef81ccda?w=1200&h=1100&fit=crop', location: 'Big Sur, California', caption: 'Somewhere between the ocean and the sky. I think I’ll stay a little longer 🌊', likes: 1284, comments: [{ id: 'c1', username: 'ellajune', text: 'This light is everything ✨' }, { id: 'c2', username: 'leowanders', text: 'Adding this to the list!' }], time: '2 HOURS AGO' },
  { id: 'post-coffee', user: people[1], image: 'https://images.unsplash.com/photo-1445116572660-236099ec97a0?w=1200&h=1100&fit=crop', location: 'Copenhagen, Denmark', caption: 'Slow mornings, strong coffee, and nowhere to be ☕️', likes: 846, comments: [{ id: 'c3', username: 'maya.chen', text: 'Need this kind of morning' }], time: '5 HOURS AGO' },
  { id: 'post-garden', user: people[2], image: 'https://images.unsplash.com/photo-1490750967868-88aa4486c946?w=1200&h=1100&fit=crop', location: 'Portland, Oregon', caption: 'A little reminder to stop and notice what’s growing 🌷', likes: 2310, comments: [{ id: 'c4', username: 'samir.jpg', text: 'Beautiful colors!' }], time: '1 DAY AGO' },
]

export const suggestions = people.slice(2)
