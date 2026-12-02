import { app } from './app.js'
import { paymentMode } from './lib/payments.js'

const port = Number(process.env.PORT ?? 4000)
// Express 5 passes listen errors (such as the port being in use) to this callback.
app.listen(port, (error) => {
  if (error) {
    console.error(error.code === 'EADDRINUSE' ? `Port ${port} is already in use. Is the API already running?` : error)
    process.exit(1)
  }
  console.log(`Calis Delice API on http://localhost:${port} (payments: ${paymentMode})`)
})
