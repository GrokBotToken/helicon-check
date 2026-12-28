# Uses current methods only.
def status(rpc, tx_id):
    # avm.getTx returns the transaction if it was accepted
    return rpc("avm.getTx", {"txID": tx_id})

def price(rpc):
    return rpc("eth_gasPrice", [])
