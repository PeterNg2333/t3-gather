const coinFormat = new Intl.NumberFormat('en-US')

const formatCoins = (amount: number) => coinFormat.format(amount)

export { formatCoins }
