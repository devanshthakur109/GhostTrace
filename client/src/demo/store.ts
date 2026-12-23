import './store.css'
import { installRecorder, visit } from './capture.ts'

const find = (id: string) => document.getElementById(id)!
const variants = ['Apricot', 'Iris', 'Mint']
const cart = [0, 0, 0]
const price = (count: number) => '₹' + (count * 4999).toLocaleString('en-IN')
const count = () => cart.reduce((total, n) => total + n, 0)
const choices = document.querySelectorAll<HTMLButtonElement>('#choices button')
let selected = 0
let page: 'product' | 'bag' | 'complete' = 'product'

function pick(index: number) {
  selected = index
  choices.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)))
  find('variant').textContent = variants[index]
  find('board').className = variants[index]
}
choices.forEach((button, index) => { button.onclick = () => pick(index) })

function updateCart() {
  find('quantity').textContent = String(count())
  find('items').replaceChildren()
  if (!count()) find('items').textContent = 'Your cart is empty.'
  cart.forEach((amount, i) => {
    if (!amount) return
    const row = document.createElement('div')
    row.className = 'row item'
    const label = document.createElement('div')
    label.textContent = 'Orbit 65 · ' + variants[i]
    const sub = document.createElement('p')
    sub.textContent = price(amount)
    label.append(sub)
    const controls = document.createElement('div')
    const minus = document.createElement('button')
    const plus = document.createElement('button')
    minus.textContent = '−'
    plus.textContent = '+'
    minus.setAttribute('aria-label', 'Remove one ' + variants[i])
    plus.setAttribute('aria-label', 'Add one ' + variants[i])
    minus.onclick = () => { cart[i]--; updateCart() }
    plus.onclick = () => { cart[i]++; updateCart() }
    controls.append(minus, String(amount), plus)
    row.append(label, controls)
    find('items').append(row)
  })
  find('total').textContent = price(count())
  const order = find('order') as HTMLButtonElement
  order.disabled = !count()
}

function go(next: typeof page) {
  if (next !== page) {
    find(page).hidden = true
    find(next).hidden = false
    page = next
    visit(next)
  }
  window.scrollTo(0, 0)
}
find('add').onclick = () => { cart[selected]++; updateCart(); go('bag') }
find('cart').onclick = () => { updateCart(); go('bag') }
find('order').onclick = () => {
  cart.fill(0)
  updateCart()
  go('complete')
}
find('home').onclick = () => go('product')
document.querySelectorAll<HTMLButtonElement>('.back').forEach(button => {
  button.onclick = () => go('product')
})

const simulate = find('simulate') as HTMLButtonElement
simulate.onclick = async () => {
  simulate.disabled = true
  find('failure').hidden = true
  try {
    const response = await fetch('/api/demo/checkout',{method:'POST'})
    if (!response.ok) {
      find('failure').hidden = false
      find('failure').scrollIntoView({block:'nearest'})
      console.error('Checkout service unavailable')
      // One intentional uncaught exception demonstrates the failure after the HTTP response.
      setTimeout(() => { throw new TypeError('Cannot confirm an incomplete checkout') }, 180)
    }
  } finally { simulate.disabled = false }
}
const normal=find('estimate') as HTMLButtonElement
const slow=find('slow') as HTMLButtonElement
const result=find('result')
async function estimate(delay:boolean) {
  normal.disabled=slow.disabled=true
  result.hidden=false
  result.textContent='Checking delivery…'
  result.scrollIntoView({block:'nearest'})
  try {
    const response=await fetch('/api/demo/shipping'+(delay?'?slow=1':''))
    if (!response.ok) throw new Error()
    await response.json()
    result.textContent='Estimated delivery in 3 to 5 business days.'
  } catch {
    result.textContent='Delivery estimate unavailable.'
  } finally { normal.disabled=slow.disabled=false }
}
normal.onclick=()=>void estimate(false)
slow.onclick=()=>void estimate(true)
installRecorder(() => page)
