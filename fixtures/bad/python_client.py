# Sample Python code using removed methods and a wide log range.
import requests

def accounts(url):
    return requests.post(url, json={"jsonrpc": "2.0", "id": 1, "method": "eth_accounts", "params": []}).json()

def balances(url, address):
    # removed in AvalancheGo v1.15.4
    return requests.post(url, json={"jsonrpc": "2.0", "id": 1, "method": "avm.getAllBalances", "params": {"address": address}}).json()

def history(w3, address, head):
    return w3.eth.get_logs({"address": address, "fromBlock": head - 5000, "toBlock": head})

def fee(block):
    return block["baseFeePerGas"]
